import type { ObjectId } from "mongodb";
import type { AnyDb } from "../../../config/db";
import {
  type AfterCommit,
  runAfterCommit,
} from "../../../core/shared/after-commit";
import {
  exhausted,
  type FieldIssue,
  invalid,
} from "../../../core/shared/errors";
import { assertInProject, idOrInvalid } from "../../../core/shared/ids";
import { retryWriteConflicts } from "../../../core/shared/locked";
import { lockProject, type ProjectDocument } from "../../projects/public";
import {
  issueNotFound,
  issueWrongProject,
  parentCycle,
  parentNotAllowed,
  parentRequired,
  parentTypeInvalid,
  projectArchived,
  typeBreaksChildren,
} from "../issues.errors";
import { type IssueDocument, type IssueType, typeOf } from "../issues.model";
import type { Mover } from "../issues.registry";
import { breaksChildren, parentRefusal } from "../issues.rules";
import type { Changed, IsMember, IssuesMongo } from "../issues.types";
import { issueChanged } from "../issues.usage";
import { distinct, invalidField } from "../issues.validation";
import { rankAfter } from "../rank";
import { splitIssueKey } from "../utils";

// The fields that name other records, checked against the issue's project.
export interface ReferenceFields {
  assigneeId?: string | null | undefined;
  labelIds?: string[] | null | undefined;
  parentId?: string | null | undefined;
  startDate?: Date | null | undefined;
  dueDate?: Date | null | undefined;
}

// Every write of a project's issues runs in one transaction that locks the
// project (`lockProject`), so numbers, ranks and the checks against the
// workflow are serialised per project: two writers never read the same
// "last" and a status or label cannot go while an issue lands on it.
export class IssuesProject {
  constructor(
    readonly mongo: IssuesMongo,
    readonly isMember: IsMember,
    readonly viewerId: string,
    readonly organisationId: string,
    readonly timeZone: string,
    readonly actorRole: Mover["role"],
  ) {}

  // The viewer, as the status gate judges a move.
  get mover(): Mover {
    return { organisationId: this.organisationId, role: this.actorRole };
  }

  async byKey(key: string): Promise<IssueDocument> {
    const found = await this.mongo.db.issues.findFirst({
      key: key.trim().toUpperCase(),
    });
    if (found) return found;
    // An old link: the prefix is a key its project had before.
    const parts = splitIssueKey(key);
    if (parts === null) throw issueNotFound();
    const project = await this.mongo.db.projects.findFirst({
      previousKeys: parts.projectKey,
    });
    const moved = project
      ? await this.mongo.db.issues.findFirst({
          projectId: project._id,
          number: parts.number,
        })
      : undefined;
    if (!moved) throw issueNotFound();
    return moved;
  }

  // The issue of a write, which must be in `projectId`.
  async byId(id: string, projectId: string): Promise<IssueDocument> {
    const found = await this.anyById(id);
    assertInProject(found.projectId, projectId, issueWrongProject);
    return found;
  }

  // The issue by id, in any project: the lookup `byId` checks the project on.
  async anyById(id: string): Promise<IssueDocument> {
    const found = await this.mongo.db.issues.findById(idOrInvalid(id, "id"));
    if (!found) throw issueNotFound();
    return found;
  }

  // Runs `work` in a transaction holding the project's lock. What `changed`
  // reports is written inside it by the registered handlers; their live events
  // go out once it has committed (the attempt that committed only).
  async inProject<T>(
    projectId: ObjectId,
    work: (
      tx: IssuesMongo & AnyDb,
      project: ProjectDocument,
      changed: Changed,
      after: (work: AfterCommit[]) => void,
    ) => Promise<T>,
    // Watching is a viewer's own mark, not a change of the issue.
    options: { archivedOk?: boolean } = {},
  ): Promise<T> {
    let later: AfterCommit[] = [];
    const result = await retryWriteConflicts(
      () =>
        this.mongo.transaction(async (tx) => {
          later = [];
          const project = await lockProject(tx, projectId);
          if (project.archivedAt && !options.archivedOk) {
            throw projectArchived();
          }
          const changed: Changed = async (verb, issue, changes) => {
            later.push(
              ...(await issueChanged(tx as IssuesMongo, {
                verb,
                issue,
                changes,
                actorId: this.viewerId,
                organisationId: this.organisationId,
              })),
            );
          };
          // The transaction holds every collection of the organisation: widened
          // once, here, for the callers that run other modules' handlers.
          return work(tx as IssuesMongo & AnyDb, project, changed, (work) => {
            later.push(...work);
          });
        }),
      exhausted,
    );
    await runAfterCommit(later);
    return result;
  }

  async checkReferences(
    tx: IssuesMongo,
    projectId: ObjectId,
    fields: ReferenceFields,
  ): Promise<void> {
    const issues: FieldIssue[] = [];
    if (fields.assigneeId && !(await this.isMember(fields.assigneeId))) {
      issues.push(invalidField("assigneeId"));
    }
    if (fields.labelIds && fields.labelIds.length > 0) {
      const ids = distinct(fields.labelIds, "labelIds");
      const found = await tx.db.labels.count({
        _id: { $in: ids },
        projectId,
      });
      if (found !== ids.length) issues.push(invalidField("labelIds"));
    }
    if (fields.parentId) {
      const parent = await tx.db.issues.findById(
        idOrInvalid(fields.parentId, "parentId"),
      );
      if (!parent?.projectId.equals(projectId)) {
        issues.push(invalidField("parentId"));
      }
    }
    if (
      fields.startDate &&
      fields.dueDate &&
      fields.startDate.getTime() > fields.dueDate.getTime()
    ) {
      issues.push(invalidField("dueDate"));
    }
    if (issues.length > 0) throw invalid(issues);
  }

  // The parent rules for an issue of `type` under `parentId` (null for none):
  // 409 with the rule that refuses it. The parent exists in the project (see
  // `checkReferences`, which runs first).
  async checkParentRules(
    tx: IssuesMongo,
    type: IssueType,
    parentId: ObjectId | null,
  ): Promise<void> {
    const parent = parentId ? await tx.db.issues.findById(parentId) : null;
    const refusal = parentRefusal(type, parent ? typeOf(parent) : null);
    if (refusal === "parent-not-allowed") throw parentNotAllowed();
    if (refusal === "parent-type-invalid") throw parentTypeInvalid();
    if (refusal === "parent-required") throw parentRequired();
  }

  // An issue that becomes `to` keeps links with its children that are fine;
  // 409 `type-breaks-children` when it would break one.
  async checkChildrenRules(
    tx: IssuesMongo,
    issueId: ObjectId,
    from: IssueType,
    to: IssueType,
  ): Promise<void> {
    const children = await tx.db.issues.findMany({
      filter: { parentId: issueId },
    });
    if (breaksChildren(from, to, children.map(typeOf))) {
      throw typeBreaksChildren();
    }
  }

  // The parent chain of `parentId` must not come back to the issue.
  async checkNoLoop(
    tx: IssuesMongo,
    issueId: ObjectId,
    parentId: ObjectId,
  ): Promise<void> {
    let current: ObjectId | null = parentId;
    for (let hops = 0; current && hops < 1000; hops++) {
      if (current.equals(issueId)) throw parentCycle();
      const next: IssueDocument | undefined =
        await tx.db.issues.findById(current);
      current = next?.parentId ?? null;
    }
  }

  // The end of a status's column: the rank after its last issue.
  async endOfColumn(
    tx: IssuesMongo,
    statusId: ObjectId,
    except?: ObjectId,
  ): Promise<string> {
    const last = await tx.db.issues.findMany({
      filter: { statusId, ...(except && { _id: { $ne: except } }) },
      sort: { rank: -1 },
      limit: 1,
    });
    return rankAfter(last[0]?.rank ?? null);
  }

  // The end of the project's backlog: the plan rank after its last issue.
  async endOfBacklog(tx: IssuesMongo, projectId: ObjectId): Promise<string> {
    const last = await tx.db.issues.findMany({
      filter: { projectId, sprintId: null },
      sort: { planRank: -1 },
      limit: 1,
    });
    return rankAfter(last[0]?.planRank ?? null);
  }
}
