import { ConflictError } from "@softistx/mongo";
import type { ObjectId } from "mongodb";
import type { AnyDb } from "../../../config/db";
import { changesFromNothing } from "../../../core/shared/changes";
import { exhausted, invalid } from "../../../core/shared/errors";
import { idOrInvalid } from "../../../core/shared/ids";
import type { ProjectDocument, StatusDocument } from "../../projects/public";
import { pointsNotAllowed } from "../issues.errors";
import { type IssueDocument, pointTypes } from "../issues.model";
import { entryRule } from "../issues.registry";
import type {
  Changed,
  CreateIssueInput,
  IsMember,
  IssuesMongo,
  NewIssue,
} from "../issues.types";
import { invalidField } from "../issues.validation";
import { createIssues } from "../utils/checks.utils";
import {
  CREATED,
  createdFormat,
  isSet,
  newIssue,
  optionalId,
  withTemplate,
} from "../utils/fields.utils";
import { knownMembers } from "../utils/members.utils";
import { creationValues } from "./field-values.service";
import type { IssuesProject } from "./issues-project.service";

// The creation of an issue: its number, its status, its place in the column.
export class IssueCreation {
  constructor(private readonly project: IssuesProject) {}

  async create(input: CreateIssueInput): Promise<IssueDocument> {
    const [created] = await this.createMany([input]);
    return created as IssueDocument;
  }

  // Several issues of one project in one transaction: all or nothing. `prepare`
  // runs first, inside it (the intake claims its report there), so a refusal
  // anywhere undoes it as well.
  async createMany(
    inputs: NewIssue[],
    prepare?: (tx: AnyDb) => Promise<void>,
  ): Promise<IssueDocument[]> {
    const first = inputs[0];
    if (!first) return [];
    for (const input of inputs) {
      const refused = createIssues(input);
      if (refused.length > 0) throw invalid(refused);
    }
    const projectId = idOrInvalid(first.projectId, "projectId");
    const isMember = await knownMembers(this.project.isMember, inputs);
    return this.project.inProject(projectId, async (tx, project, changed) => {
      await prepare?.(tx);
      const made: IssueDocument[] = [];
      for (const [index, input] of inputs.entries()) {
        const path = `issues.${index}.fields`;
        const checks = { fieldsPath: path, isMember };
        made.push(await this.createIn(tx, project, changed, input, checks));
      }
      return made;
    });
  }

  private templateOf(
    tx: IssuesMongo,
    projectId: ObjectId,
    given: CreateIssueInput,
  ) {
    return tx.db.issueTemplates.findFirst({
      projectId,
      type: given.type ?? "task",
    });
  }

  private async createIn(
    tx: IssuesMongo,
    project: ProjectDocument,
    changed: Changed,
    given: NewIssue,
    { fieldsPath, isMember }: { fieldsPath: string; isMember: IsMember },
  ): Promise<IssueDocument> {
    const projectId = project._id;
    // What the creator left out comes from the type's template.
    const input = withTemplate(
      given,
      await this.templateOf(tx, projectId, given),
    );
    const status = await this.entryStatus(tx, projectId, input);
    await this.project.checkReferences(tx, projectId, input, isMember);
    await this.project.checkParentRules(
      tx,
      input.type ?? "task",
      optionalId(input.parentId, "parentId"),
    );
    if (isSet(input.points) && !pointTypes.includes(input.type ?? "task")) {
      throw pointsNotAllowed();
    }
    const custom = await creationValues(
      tx,
      projectId,
      input.type ?? "task",
      given.fields ?? [],
      isMember,
      fieldsPath,
    );
    const written = {
      statusId: status._id,
      descriptionFormat: createdFormat(given),
    };
    return this.insert(tx, project, changed, input, written, custom);
  }

  // The status asked for, else the default one, checked against the type's
  // entry rule.
  private async entryStatus(
    tx: IssuesMongo,
    projectId: ObjectId,
    input: CreateIssueInput,
  ): Promise<StatusDocument> {
    const statusId = optionalId(input.statusId, "statusId");
    const refusal = await entryRule(tx, projectId, input.type ?? "task");
    const status = statusId
      ? await tx.db.statuses.findById(statusId)
      : await this.defaultStatus(tx, projectId, (s) => !refusal(s));
    if (!status?.projectId.equals(projectId)) {
      throw invalid([invalidField("statusId")]);
    }
    // An accepted report lands in triage, whatever the workflow.
    const refused = input.clientReportId ? null : refusal(status);
    if (refused) throw refused;
    return status;
  }

  // Numbers the issue, places it and writes it with its `created` activity.
  private async insert(
    tx: IssuesMongo,
    project: ProjectDocument,
    changed: Changed,
    input: CreateIssueInput,
    written: Pick<
      Parameters<typeof newIssue>[1],
      "statusId" | "descriptionFormat"
    >,
    custom: Awaited<ReturnType<typeof creationValues>>,
  ): Promise<IssueDocument> {
    const projectId = project._id;
    const number = await this.nextNumber(tx, projectId);
    try {
      const fields = newIssue(input, {
        projectId,
        ...written,
        number,
        key: `${project.key}-${number}`,
        rank: await this.project.endOfColumn(tx, written.statusId),
        planRank: await this.project.endOfBacklog(tx, projectId),
        reporterId: this.project.viewerId,
      });
      const created = await tx.db.issues.create({
        ...fields,
        ...(custom.changes.length > 0 && { fieldValues: custom.fieldValues }),
      });
      await changed("created", created, [
        ...changesFromNothing(created, CREATED),
        ...custom.changes,
      ]);
      return created;
    } catch (error) {
      // Cannot happen under the project's lock; kept as a refusal, not a 500.
      if (error instanceof ConflictError) throw exhausted();
      throw error;
    }
  }

  // Where an issue lands without a status: the first backlog status its
  // workflow takes, else the first it takes.
  private async defaultStatus(
    tx: IssuesMongo,
    projectId: ObjectId,
    takes: (status: StatusDocument) => boolean,
  ) {
    const all = await tx.db.statuses.findMany({
      filter: { projectId },
      sort: { order: 1 },
    });
    const statuses = all.filter(takes);
    return statuses.find((s) => s.category === "backlog") ?? statuses[0];
  }

  // The project's next gap-free number.
  private async nextNumber(tx: IssuesMongo, projectId: ObjectId) {
    const counter = await tx.db.issueCounters.findFirst({ projectId });
    const number = (counter?.last ?? 0) + 1;
    if (counter)
      await tx.db.issueCounters.update(counter._id, { last: number });
    else await tx.db.issueCounters.create({ projectId, last: number });
    return number;
  }
}
