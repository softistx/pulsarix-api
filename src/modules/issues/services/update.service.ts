import type { ObjectId } from "mongodb";
import type { AfterCommit } from "../../../core/shared/after-commit";
import { changesBetween } from "../../../core/shared/changes";
import { invalid } from "../../../core/shared/errors";
import { idOrInvalid } from "../../../core/shared/ids";
import { issueNotFound, issueStale, pointsNotAllowed } from "../issues.errors";
import { type IssueDocument, pointTypes, typeOf } from "../issues.model";
import { checkMove, sprintLeft } from "../issues.registry";
import type {
  BulkUpdateIssueInput,
  BulkUpdateResult,
  IsMember,
  IssuesMongo,
  UpdateIssueInput,
} from "../issues.types";
import { invalidField } from "../issues.validation";
import { bulkIssues, updateIssues } from "../utils/checks.utils";
import {
  isSet,
  MOVED,
  optionalId,
  staleText,
  TRACKED,
  updatedFields,
} from "../utils/fields.utils";
import { knownMembers } from "../utils/members.utils";
import { failureOf, labelChanges, patchInput } from "../utils/patch.utils";
import { applyFields, fieldWrites } from "./field-values.service";
import type { IssuesProject } from "./issues-project.service";
import type { IssueMoves } from "./move.service";
import { IssuePlanning } from "./planning.service";

// The edits of an issue, one by one and in bulk.
export class IssueUpdates {
  constructor(
    private readonly project: IssuesProject,
    private readonly moves: IssueMoves,
  ) {}

  // A field left out stays as it is; null clears `assigneeId`, `parentId`,
  // `startDate`, `dueDate`, `estimateHours` and `points`, and is refused for
  // the others. A `statusId` enters that status as `moveIssue` does (the end
  // of its column), in the same write and the same activity row: a refusal of
  // either leaves the issue as it was.
  async update(
    id: string,
    input: UpdateIssueInput,
    projectId: string,
  ): Promise<IssueDocument> {
    const refused = updateIssues(input);
    if (refused.length > 0) throw invalid(refused);
    const target = isSet(input.statusId)
      ? idOrInvalid(input.statusId, "statusId")
      : null;
    const current = await this.project.byId(id, projectId);
    const isMember = await knownMembers(this.project.isMember, [input]);
    return this.project.inProject(
      current.projectId,
      async (tx, _, changed, after) => {
        const issue = await tx.db.issues.findById(current._id);
        if (!issue) throw issueNotFound();
        if (staleText(input, issue)) throw issueStale();
        const { write, fieldChanges } = await this.editOf(
          tx,
          issue,
          input,
          isMember,
        );
        // The status the issue already has is no move.
        const entry =
          target && !target.equals(issue.statusId)
            ? await this.moves.enter(
                tx,
                { ...issue, ...write } as IssueDocument,
                target,
              )
            : null;
        const updated = await tx.db.issues.update(issue._id, {
          ...write,
          ...entry?.write,
        });
        const changes = [
          ...changesBetween(issue, updated, [...TRACKED, ...MOVED]),
          ...fieldChanges,
        ];
        const verb = entry ? "moved" : "updated";
        if (changes.length > 0) await changed(verb, updated, changes);
        if (entry?.passed) after(await entry.passed(updated));
        return this.unplanned(tx, updated, after);
      },
    );
  }

  // The fields an edit writes, every one checked; nothing is written here.
  private async editOf(
    tx: IssuesMongo,
    issue: IssueDocument,
    input: UpdateIssueInput,
    isMember: IsMember,
  ) {
    const references = {
      assigneeId: input.assigneeId,
      labelIds: input.labelIds,
      parentId: input.parentId,
      startDate:
        input.startDate !== undefined ? input.startDate : issue.startDate,
      dueDate: input.dueDate !== undefined ? input.dueDate : issue.dueDate,
    };
    await this.project.checkReferences(
      tx,
      issue.projectId,
      references,
      isMember,
    );
    if (input.parentId) {
      await this.project.checkNoLoop(
        tx,
        issue._id,
        idOrInvalid(input.parentId, "parentId"),
      );
    }
    await this.checkTypeRules(tx, issue, input);
    const custom = applyFields(
      issue,
      await fieldWrites(tx, issue.projectId, input.fields ?? [], isMember),
    );
    return {
      write: {
        ...updatedFields(input, issue),
        ...this.pointsFor(issue, input),
        ...(custom.changes.length > 0 && { fieldValues: custom.fieldValues }),
      },
      fieldChanges: custom.changes,
    };
  }

  // The issue as `input` would leave it, for the move's conditions.
  private async patchedIssue(issue: IssueDocument, input: UpdateIssueInput) {
    const writes = await this.writesOf(
      this.project.mongo,
      issue.projectId,
      input.fields,
    );
    const patched = {
      ...issue,
      ...updatedFields(input, issue),
      fieldValues: applyFields(issue, writes).fieldValues,
    } as IssueDocument;
    return { ...patched, type: typeOf(patched) };
  }

  private writesOf(
    mongo: IssuesMongo,
    projectId: ObjectId,
    fields: UpdateIssueInput["fields"],
  ) {
    return fieldWrites(mongo, projectId, fields ?? [], (accountId) =>
      this.project.isMember(accountId),
    );
  }

  // An Epic or a Sub-task is not planned: an issue that becomes one while it
  // is in a sprint goes back to the backlog in the same transaction, and an
  // active sprint it leaves snapshots its scope change.
  private async unplanned(
    tx: IssuesMongo,
    issue: IssueDocument,
    after: (work: AfterCommit[]) => void,
  ): Promise<IssueDocument> {
    const { sprintId } = issue;
    const type = typeOf(issue);
    if (!sprintId || (type !== "epic" && type !== "subTask")) return issue;
    const planning = new IssuePlanning(
      this.project.viewerId,
      this.project.organisationId,
    );
    const placed = await planning.place(tx, [issue], null);
    after(placed.later);
    await sprintLeft(tx, sprintId, this.project.timeZone, new Date());
    return placed.issues[0] ?? issue;
  }

  // Points follow the type the issue ends with: an Epic or a Sub-task carries
  // none, so points given for one are refused (409) and a change to such a
  // type clears the stored points (the activity records it, `points` being
  // tracked). A null never needs a check.
  private pointsFor(
    issue: IssueDocument,
    input: UpdateIssueInput,
  ): { points?: null } {
    if (pointTypes.includes(input.type ?? typeOf(issue))) return {};
    if (isSet(input.points)) throw pointsNotAllowed();
    return isSet(issue.points) ? { points: null } : {};
  }

  // The parent rules, for the pair the edit changes: a type given that is the
  // current one, or a parent that is the same, is no change, so a link that
  // already broke the rules survives an unrelated edit.
  private async checkTypeRules(
    tx: IssuesMongo,
    issue: IssueDocument,
    input: UpdateIssueInput,
  ): Promise<void> {
    const from = typeOf(issue);
    const to = input.type ?? from;
    const parentId =
      input.parentId === undefined
        ? issue.parentId
        : optionalId(input.parentId, "parentId");
    const parentMoved =
      (parentId?.toHexString() ?? null) !==
      (issue.parentId?.toHexString() ?? null);
    if (to !== from || parentMoved) {
      await this.project.checkParentRules(tx, to, parentId);
    }
    if (to !== from) {
      await this.project.checkChildrenRules(tx, issue._id, from, to);
    }
  }

  // Applies one patch to many issues, each through `update` (and `move` for
  // the status), so each has its own checks, activity row and live event. An
  // issue that is refused is reported in `failures`; the others are written.
  async bulkUpdate(
    ids: string[],
    patch: BulkUpdateIssueInput,
    projectId: string,
  ): Promise<BulkUpdateResult> {
    const refused = bulkIssues(patch);
    if (refused.length > 0) throw invalid(refused);
    // A malformed `projectId` refuses the call; an issue of another project
    // is listed in `failures` like any other refused issue.
    const project = idOrInvalid(projectId, "projectId");
    // A wrong field or value refuses the call, before any issue is written.
    await this.writesOf(this.project.mongo, project, patch.fields);
    const { add, remove } = labelChanges(patch);
    const statusId = optionalId(patch.statusId, "statusId");
    const result: BulkUpdateResult = { updated: [], failures: [] };
    for (const id of new Set(ids)) {
      try {
        result.updated.push(
          await this.applyPatch(id, patch, {
            add,
            remove,
            statusId,
            projectId,
          }),
        );
      } catch (error) {
        result.failures.push(failureOf(id, error));
      }
    }
    return result;
  }

  private async applyPatch(
    id: string,
    patch: BulkUpdateIssueInput,
    parts: {
      add: ReturnType<typeof labelChanges>["add"];
      remove: Set<string>;
      statusId: ReturnType<typeof optionalId>;
      projectId: string;
    },
  ): Promise<IssueDocument> {
    const { add, remove, statusId } = parts;
    let issue = await this.project.byId(id, parts.projectId);
    if (statusId) {
      // Refused before any write, so a refused status leaves the issue as is.
      const status = await this.project.mongo.db.statuses.findById(statusId);
      if (!status?.projectId.equals(issue.projectId)) {
        throw invalid([invalidField("statusId")]);
      }
      if (!status._id.equals(issue.statusId)) {
        const patched = patchInput(patch, issue, add, remove);
        await checkMove(
          this.project.mongo,
          await this.patchedIssue(issue, patched),
          status,
          this.project.mover,
        );
      }
    }
    const input = patchInput(patch, issue, add, remove);
    if (Object.keys(input).length > 0)
      issue = await this.update(id, input, parts.projectId);
    if (statusId && !issue.statusId.equals(statusId)) {
      issue = await this.moves.move(
        id,
        statusId.toHexString(),
        undefined,
        undefined,
        parts.projectId,
      );
    }
    return issue;
  }
}
