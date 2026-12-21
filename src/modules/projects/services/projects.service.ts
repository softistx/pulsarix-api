import { ConflictError, toObjectId } from "@softistx/mongo";
import {
  exhausted,
  type FieldIssue,
  invalid,
  required,
} from "../../../core/shared/errors";
import { retryWriteConflicts } from "../../../core/shared/locked";
import { keyReserved, keyTaken, projectNotFound } from "../projects.errors";
import { lockProject } from "../projects.lock";
import {
  defaultPublicState,
  type ProjectDocument,
  projectIcon,
  projectKey,
} from "../projects.model";
import { defaultWorkflow, nextPreviousKeys } from "../projects.rules";
import { defaultTemplates } from "../projects.templates";
import {
  checkSprintsOff,
  keyChanged,
  type ProjectsMongo,
} from "../projects.usage";

export interface CreateProjectInput {
  key: string;
  name: string;
  description?: string | null;
  leadId?: string | null;
  icon?: string | null;
}

export interface UpdateProjectInput {
  key?: string | null;
  icon?: string | null;
  name?: string | null;
  description?: string | null;
  leadId?: string | null;
  sprintsEnabled?: boolean | null;
  sprintLengthWeeks?: number | null;
}

// Whether an account is a member of the organisation: a project's lead must be.
export type IsMember = (accountId: string) => Promise<boolean>;

// The projects of ONE organisation, for one request of a member (the resolver
// checked the permission). Making a project makes its default workflow with
// it, in one transaction.
export class ProjectsService {
  constructor(
    private readonly mongo: ProjectsMongo,
    private readonly isMember: IsMember,
  ) {}

  async list(includeArchived: boolean): Promise<ProjectDocument[]> {
    return this.mongo.db.projects.findMany({
      filter: includeArchived ? {} : { archivedAt: null },
      sort: { key: 1 },
    });
  }

  async byKey(key: string): Promise<ProjectDocument> {
    const wanted = key.trim().toUpperCase();
    // The current key first, then a key the project had before (old links).
    const found =
      (await this.mongo.db.projects.findFirst({ key: wanted })) ??
      (await this.mongo.db.projects.findFirst({ previousKeys: wanted }));
    if (!found) throw projectNotFound();
    return found;
  }

  async byId(id: string): Promise<ProjectDocument> {
    const found = await this.mongo.db.projects.findById(toObjectId(id));
    if (!found) throw projectNotFound();
    return found;
  }

  // The workflow and the templates a new project starts with.
  private async seed(tx: ProjectsMongo, project: ProjectDocument) {
    await tx.db.statuses.createMany(
      defaultWorkflow.map((status, order) => ({
        ...status,
        publicState: defaultPublicState[status.category],
        projectId: project._id,
        order,
      })),
    );
    const settings = await tx.db.settings.findFirst({ _id: "main" });
    await tx.db.issueTemplates.createMany(
      defaultTemplates(settings?.defaultLocale ?? "en").map((template) => ({
        ...template,
        projectId: project._id,
      })),
    );
  }

  async create(input: CreateProjectInput): Promise<ProjectDocument> {
    const key = input.key.trim().toUpperCase();
    const name = input.name.trim();
    const issues: FieldIssue[] = [];
    if (!projectKey.safeParse(key).success) {
      issues.push({ path: "key", code: "validation.errors.invalid" });
    }
    if (!name)
      issues.push({ path: "name", code: "validation.errors.required" });
    if (input.leadId && !(await this.isMember(input.leadId))) {
      issues.push({ path: "leadId", code: "validation.errors.invalid" });
    }
    if (
      input.icon !== undefined &&
      input.icon !== null &&
      !projectIcon.safeParse(input.icon).success
    ) {
      issues.push({ path: "icon", code: "validation.errors.invalid" });
    }
    if (issues.length > 0) throw invalid(issues);
    try {
      return await retryWriteConflicts(
        () =>
          this.mongo.transaction(async (tx) => {
            if (await tx.db.projects.exists({ key })) throw keyTaken(key);
            if (await tx.db.projects.exists({ previousKeys: key })) {
              throw keyReserved(key);
            }
            const project = await tx.db.projects.create({
              key,
              name,
              description: input.description?.trim() ?? "",
              leadId: input.leadId ?? null,
              icon: input.icon ?? null,
            });
            await this.seed(tx, project);
            return project;
          }),
        exhausted,
      );
    } catch (error) {
      // The unique index is the last word when two creations race.
      if (error instanceof ConflictError) throw keyTaken(key);
      throw error;
    }
  }

  // A field left out stays as it is; null is refused for `name`, `key`,
  // `sprintsEnabled` and `sprintLengthWeeks`, and clears `leadId` and `icon`.
  // A new key rewrites the issues' keys (`changeKey`). Turning sprints off is
  // refused while one is active (the sprints module's check).
  async update(id: string, input: UpdateProjectInput) {
    const issues: FieldIssue[] = required(input, [
      "name",
      "key",
      "sprintsEnabled",
      "sprintLengthWeeks",
    ]);
    const name = input.name?.trim();
    if (name === "")
      issues.push({ path: "name", code: "validation.errors.required" });
    const key = input.key?.trim().toUpperCase();
    if (key !== undefined && !projectKey.safeParse(key).success) {
      issues.push({ path: "key", code: "validation.errors.invalid" });
    }
    if (
      input.icon !== undefined &&
      input.icon !== null &&
      !projectIcon.safeParse(input.icon).success
    ) {
      issues.push({ path: "icon", code: "validation.errors.invalid" });
    }
    if (input.leadId && !(await this.isMember(input.leadId))) {
      issues.push({ path: "leadId", code: "validation.errors.invalid" });
    }
    if (issues.length > 0) throw invalid(issues);
    const project = await this.byId(id);
    const patch = {
      ...(name !== undefined && name !== null && { name }),
      ...(input.description !== undefined &&
        input.description !== null && {
          description: input.description.trim(),
        }),
      ...(input.leadId !== undefined && { leadId: input.leadId }),
      ...(input.icon !== undefined && { icon: input.icon }),
      ...(typeof input.sprintsEnabled === "boolean" && {
        sprintsEnabled: input.sprintsEnabled,
      }),
      ...(typeof input.sprintLengthWeeks === "number" && {
        sprintLengthWeeks: input.sprintLengthWeeks,
      }),
    };
    const newKey = key !== undefined && key !== project.key ? key : null;
    const sprintsOff =
      input.sprintsEnabled === false && project.sprintsEnabled === true;
    if (newKey === null && !sprintsOff) {
      return this.mongo.db.projects.update(project._id, patch);
    }
    // Under the project's lock, so a sprint cannot be started and an issue
    // cannot be made with the old key meanwhile.
    try {
      return await retryWriteConflicts(
        () =>
          this.mongo.transaction(async (tx) => {
            const locked = await lockProject(tx, project._id);
            if (sprintsOff) await checkSprintsOff(tx, project._id);
            const keys =
              newKey === null ? {} : await this.changeKey(tx, locked, newKey);
            return tx.db.projects.update(project._id, { ...patch, ...keys });
          }),
        exhausted,
      );
    } catch (error) {
      // The unique index is the last word when two changes race.
      if (error instanceof ConflictError && newKey !== null)
        throw keyTaken(newKey);
      throw error;
    }
  }

  // Moves the project to `key`: refused when another project uses it or used
  // it before; the old key goes to `previousKeys` and the issues are told, in
  // the same transaction.
  private async changeKey(
    tx: ProjectsMongo,
    project: ProjectDocument,
    key: string,
  ) {
    const other = { _id: { $ne: project._id } };
    if (await tx.db.projects.exists({ ...other, key })) throw keyTaken(key);
    if (await tx.db.projects.exists({ ...other, previousKeys: key })) {
      throw keyReserved(key);
    }
    await keyChanged(tx, project._id, key);
    return {
      key,
      previousKeys: nextPreviousKeys(
        project.previousKeys ?? [],
        project.key,
        key,
      ),
    };
  }

  // Archiving keeps everything and hides the project from the default list;
  // it is repeatable and so is its reverse.
  async setArchived(id: string, archived: boolean) {
    const project = await this.byId(id);
    if (!!project.archivedAt === archived) return project;
    return this.mongo.db.projects.update(project._id, {
      archivedAt: archived ? new Date() : null,
    });
  }
}
