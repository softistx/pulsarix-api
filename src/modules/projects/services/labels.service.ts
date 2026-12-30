import { ConflictError, toObjectId } from "@softistx/mongo";
import type { ObjectId } from "mongodb";
import {
  exhausted,
  type FieldIssue,
  invalid,
  required,
} from "../../../core/shared/errors";
import { assertInProject } from "../../../core/shared/ids";
import { retryWriteConflicts } from "../../../core/shared/locked";
import {
  labelNameTaken,
  labelNotFound,
  projectWrongProject,
} from "../projects.errors";
import { lockWritableProject } from "../projects.lock";
import { colour, type LabelDocument } from "../projects.model";
import { labelRemoved, type ProjectsMongo } from "../projects.usage";
import { LABELS_ORDER } from "../projects.utils";

export interface CreateLabelInput {
  projectId: string;
  name: string;
  colour: string;
  billable?: boolean | null | undefined;
}

export interface UpdateLabelInput {
  name?: string | null;
  colour?: string | null;
  billable?: boolean | null | undefined;
}

// The labels of the organisation's projects.
export class LabelsService {
  constructor(private readonly mongo: ProjectsMongo) {}

  list(projectId: string): Promise<LabelDocument[]> {
    return this.mongo.db.labels.findMany({
      filter: { projectId: toObjectId(projectId) },
      ...LABELS_ORDER,
    });
  }

  // One transaction on the project, locked and not archived.
  private writing<T>(
    projectId: ObjectId,
    work: (tx: ProjectsMongo) => Promise<T>,
  ): Promise<T> {
    return retryWriteConflicts(
      () =>
        this.mongo.transaction(async (tx) => {
          await lockWritableProject(tx, projectId);
          return work(tx);
        }),
      exhausted,
    );
  }

  // The label, which must be in `projectId`.
  private async byId(id: string, projectId: string) {
    const found = await this.mongo.db.labels.findById(toObjectId(id));
    if (!found) throw labelNotFound();
    assertInProject(found.projectId, projectId, projectWrongProject);
    return found;
  }

  async create(input: CreateLabelInput): Promise<LabelDocument> {
    const name = input.name.trim();
    const issues: FieldIssue[] = [];
    if (!name)
      issues.push({ path: "name", code: "validation.errors.required" });
    if (!colour.safeParse(input.colour).success) {
      issues.push({ path: "colour", code: "validation.errors.invalid" });
    }
    if (issues.length > 0) throw invalid(issues);
    const projectId = toObjectId(input.projectId);
    try {
      return await this.writing(projectId, (tx) =>
        tx.db.labels.create({
          projectId,
          name,
          colour: input.colour,
          billable: input.billable ?? null,
        }),
      );
    } catch (error) {
      if (error instanceof ConflictError) throw labelNameTaken(name);
      throw error;
    }
  }

  async update(
    id: string,
    input: UpdateLabelInput,
    projectId: string,
  ): Promise<LabelDocument> {
    const issues: FieldIssue[] = required(input, ["name", "colour"]);
    const name = input.name?.trim();
    if (name === "")
      issues.push({ path: "name", code: "validation.errors.required" });
    if (input.colour && !colour.safeParse(input.colour).success) {
      issues.push({ path: "colour", code: "validation.errors.invalid" });
    }
    if (issues.length > 0) throw invalid(issues);
    const label = await this.byId(id, projectId);
    try {
      return await this.writing(label.projectId, (tx) =>
        tx.db.labels.update(label._id, {
          ...(name && { name }),
          ...(input.colour && { colour: input.colour }),
          ...(input.billable !== undefined && { billable: input.billable }),
        }),
      );
    } catch (error) {
      if (error instanceof ConflictError) throw labelNameTaken(name ?? "");
      throw error;
    }
  }

  // Answers the label's id. The issues that carry it let it go in the same
  // transaction (`registerLabelRemoval`).
  async delete(id: string, projectId: string): Promise<string> {
    const label = await this.byId(id, projectId);
    // The lock also serialises it with a template being set.
    await this.writing(label.projectId, async (tx) => {
      await labelRemoved(tx, label.id);
      // The templates that named it stop naming it.
      await tx.db.issueTemplates.updateMany(
        { labelIds: label._id },
        { $pull: { labelIds: label._id } },
      );
      await tx.db.labels.hardDelete(label._id);
    });
    return label.id;
  }
}
