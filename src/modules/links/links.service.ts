import { ConflictError } from "@softistx/mongo";
import type { ModuleMongo } from "../../config/db";
import {
  type AfterCommit,
  runAfterCommit,
} from "../../core/shared/after-commit";
import { exhausted } from "../../core/shared/errors";
import { idOrInvalid } from "../../core/shared/ids";
import { retryWriteConflicts } from "../../core/shared/locked";
import {
  assertProjectWritable,
  type IssueDocument,
  issueChanged,
  issueNotFound,
  linkExists,
  linkNotFound,
  linkSelf,
} from "../issues/public";
import type { LinkKind } from "./links.model";
import {
  directionOf,
  ends,
  type IssueLinkView,
  linkText,
  seenProject,
} from "./links.utils";

export type LinksMongo = ModuleMongo<"links">;

export interface AddLinkInput {
  kind: LinkKind;
  targetId: string;
}

// The links of issues: added and removed in one transaction that journals both
// issues (the activity row and the live events of an edit), read from either
// side by the loaders.
export class LinksService {
  constructor(
    private readonly mongo: LinksMongo,
    private readonly viewerId: string,
    private readonly organisationId: string,
  ) {}

  // Links `issueId` to the target; answers the link as `issueId` reads it.
  async add(issueId: string, input: AddLinkInput): Promise<IssueLinkView> {
    const fromId = idOrInvalid(issueId, "issueId");
    const toId = idOrInvalid(input.targetId, "targetId");
    if (fromId.equals(toId)) throw linkSelf();
    return this.write(async (tx, later) => {
      const issue = await tx.db.issues.findById(fromId);
      const target = await tx.db.issues.findById(toId);
      if (!issue || !target) throw issueNotFound();
      await this.assertSeen(tx, target);
      await this.assertWritable(tx, issue, target);
      const stored = { ...ends(input.kind, fromId, toId), kind: input.kind };
      if (await tx.db.issueLinks.exists(stored)) throw linkExists();
      const created = await tx.db.issueLinks.create(stored).catch((error) => {
        throw error instanceof ConflictError ? linkExists() : error;
      });
      const own = created.fromId.equals(fromId);
      const [from, to] = own ? [issue, target] : [target, issue];
      later.push(...(await this.journal(tx, from, to, input.kind, "added")));
      return {
        id: created.id,
        direction: directionOf(input.kind, own),
        issue: target,
      };
    });
  }

  // Answers the link's id.
  async remove(id: string): Promise<string> {
    const linkId = idOrInvalid(id);
    return this.write(async (tx, later) => {
      const link = await tx.db.issueLinks.findById(linkId);
      if (!link) throw linkNotFound();
      const from = await tx.db.issues.findById(link.fromId);
      const to = await tx.db.issues.findById(link.toId);
      if (from && to) {
        await this.assertSeen(tx, from, linkNotFound);
        await this.assertSeen(tx, to, linkNotFound);
        await this.assertWritable(tx, from, to);
      }
      await tx.db.issueLinks.hardDelete(link._id);
      if (from && to) {
        later.push(...(await this.journal(tx, from, to, link.kind, "removed")));
      }
      return link.id;
    });
  }

  // Runs `work` in a transaction; the live events it collects in `later` go
  // out once it has committed.
  private async write<T>(
    work: (tx: LinksMongo, later: AfterCommit[]) => Promise<T>,
  ): Promise<T> {
    let later: AfterCommit[] = [];
    const result = await retryWriteConflicts(
      () =>
        this.mongo.transaction(async (tx) => {
          later = [];
          return work(tx as LinksMongo, later);
        }),
      exhausted,
    );
    await runAfterCommit(later);
    return result;
  }

  // The change on both issues, as an edit of their `links` (the activity row,
  // the live events of the board and of each issue).
  private async journal(
    tx: LinksMongo,
    from: IssueDocument,
    to: IssueDocument,
    kind: LinkKind,
    change: "added" | "removed",
  ): Promise<AfterCommit[]> {
    const later: AfterCommit[] = [];
    const sides = [
      { issue: from, text: linkText(directionOf(kind, true), to.key) },
      { issue: to, text: linkText(directionOf(kind, false), from.key) },
    ];
    for (const { issue, text } of sides) {
      later.push(
        ...(await issueChanged(tx as never, {
          verb: "updated",
          issue,
          actorId: this.viewerId,
          organisationId: this.organisationId,
          changes: [
            {
              field: "links",
              from: change === "removed" ? text : null,
              to: change === "added" ? text : null,
            },
          ],
        })),
      );
    }
    return later;
  }

  // Both issues' projects take writes (an archived one refuses, 409).
  private async assertWritable(
    tx: LinksMongo,
    issue: IssueDocument,
    target: IssueDocument,
  ) {
    await assertProjectWritable(tx as never, issue.projectId, { lock: true });
    if (!target.projectId.equals(issue.projectId)) {
      await assertProjectWritable(tx as never, target.projectId, {
        lock: true,
      });
    }
  }

  // An issue of a project the viewer cannot see is as good as absent.
  private async assertSeen(
    tx: LinksMongo,
    issue: IssueDocument,
    refusal: () => Error = issueNotFound,
  ) {
    const project = await tx.db.projects.findById(issue.projectId);
    if (!seenProject(project)) throw refusal();
  }
}
