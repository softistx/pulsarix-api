import type { ObjectId } from "mongodb";
import type { AnyDb } from "../../../config/db";
import { changesBetween } from "../../../core/shared/changes";
import { issueNotFound } from "../issues.errors";
import type { IssueDocument } from "../issues.model";
import type { Mover } from "../issues.registry";
import type {
  BulkUpdateIssueInput,
  BulkUpdateResult,
  CreateIssueInput,
  IsMember,
  IssuesMongo,
  NewIssue,
  UpdateIssueInput,
} from "../issues.types";
import { issueRemoved, issuesChanged } from "../issues.usage";
import { orphanGroups } from "../utils/orphan.utils";
import { IssueCreation } from "./create.service";
import { IssuesProject } from "./issues-project.service";
import { IssueMoves } from "./move.service";
import { IssueUpdates } from "./update.service";

// The issues of an organisation: reads, deletion and watching here, the
// creation, the edits and the moves in their own services.
export class IssuesService {
  private readonly project: IssuesProject;
  private readonly creation: IssueCreation;
  private readonly moves: IssueMoves;
  private readonly updates: IssueUpdates;

  constructor(
    mongo: IssuesMongo,
    isMember: IsMember,
    private readonly viewerId: string,
    organisationId: string,
    timeZone: string,
    actorRole: Mover["role"],
  ) {
    this.project = new IssuesProject(
      mongo,
      isMember,
      viewerId,
      organisationId,
      timeZone,
      actorRole,
    );
    this.creation = new IssueCreation(this.project);
    this.moves = new IssueMoves(this.project);
    this.updates = new IssueUpdates(this.project, this.moves);
  }

  byKey(key: string): Promise<IssueDocument> {
    return this.project.byKey(key);
  }

  create(input: CreateIssueInput): Promise<IssueDocument> {
    return this.creation.create(input);
  }

  // Several issues of one project, all or nothing; `prepare` runs first in the
  // same transaction.
  createMany(
    inputs: NewIssue[],
    prepare?: (tx: AnyDb) => Promise<void>,
  ): Promise<IssueDocument[]> {
    return this.creation.createMany(inputs, prepare);
  }

  update(
    id: string,
    input: UpdateIssueInput,
    projectId: string,
  ): Promise<IssueDocument> {
    return this.updates.update(id, input, projectId);
  }

  bulkUpdate(
    ids: string[],
    patch: BulkUpdateIssueInput,
    projectId: string,
  ): Promise<BulkUpdateResult> {
    return this.updates.bulkUpdate(ids, patch, projectId);
  }

  move(
    id: string,
    statusId: string,
    beforeId: string | null | undefined,
    afterId: string | null | undefined,
    projectId: string,
  ): Promise<IssueDocument> {
    return this.moves.move(id, statusId, beforeId, afterId, projectId);
  }

  // Answers the issue's id. Its children lose their parent; a Sub-task would
  // be left without one, so it becomes a Task (one activity row each),
  // in as many writes whatever their number.
  async delete(id: string, projectId: string): Promise<string> {
    const current = await this.project.byId(id, projectId);
    await this.project.inProject(
      current.projectId,
      async (tx, _, changed, after) => {
        await tx.db.issues.hardDelete(current._id);
        await changed("deleted", current, []);
        await issueRemoved(tx as IssuesMongo, current.id);
        after(await this.detachChildren(tx, current._id));
      },
    );
    return current.id;
  }

  private async detachChildren(tx: IssuesMongo, parentId: ObjectId) {
    const children = await tx.db.issues.findMany({ filter: { parentId } });
    if (children.length === 0) return [];
    for (const { ids, patch } of orphanGroups(children)) {
      await tx.db.issues.updateMany({ _id: { $in: ids } }, patch);
    }
    const detached = await tx.db.issues.findMany({
      filter: { _id: { $in: children.map((child) => child._id) } },
    });
    const byId = new Map(detached.map((issue) => [issue.id, issue]));
    return issuesChanged(
      tx,
      children.map((child) => {
        const issue = byId.get(child.id) as IssueDocument;
        return {
          verb: "updated",
          issue,
          changes: changesBetween(child, issue, ["type", "parentId"]),
          actorId: this.viewerId,
          organisationId: this.project.organisationId,
        };
      }),
    );
  }

  // Repeatable, and so is its reverse.
  async setWatching(
    id: string,
    watching: boolean,
    projectId: string,
  ): Promise<IssueDocument> {
    const current = await this.project.byId(id, projectId);
    return this.project.inProject(
      current.projectId,
      async (tx) => {
        const issue = await tx.db.issues.findById(current._id);
        if (!issue) throw issueNotFound();
        if (issue.watcherIds.includes(this.viewerId) === watching) return issue;
        return tx.db.issues.update(issue._id, {
          watcherIds: watching
            ? [...issue.watcherIds, this.viewerId]
            : issue.watcherIds.filter((account) => account !== this.viewerId),
        });
      },
      { archivedOk: !watching },
    );
  }
}
