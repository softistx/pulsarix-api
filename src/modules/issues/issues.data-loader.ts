import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import type { IssueProgress } from "@/generated/graphql/resolvers";
import { grouped } from "../../core/shared/ids";
import type { IssueDocument } from "./issues.model";
import { progressOf } from "./issues.rules";
import type { IssuesMongo } from "./issues.types";

// The progress of issues, per request: an issue list asks for many at once, so
// a page is two reads (the children, then their statuses), not two per issue.
// `mongoOf` runs the read guard (once per batch). Keys are issue ids.
export function issuesLoaders(mongoOf: () => Promise<IssuesMongo>) {
  return {
    // An issue by id (a `parent`), one read for a page.
    byId: new DataLoader<string, IssueDocument | null>(async (ids) => {
      const mongo = await mongoOf();
      const found = await mongo.db.issues.findMany({
        filter: { _id: { $in: ids.map((id) => toObjectId(id)) } },
      });
      const byId = new Map(found.map((issue) => [issue.id, issue]));
      return ids.map((id) => byId.get(id) ?? null);
    }),
    progress: new DataLoader<string, IssueProgress>(async (ids) => {
      const mongo = await mongoOf();
      const children: Pick<
        IssueDocument,
        "parentId" | "statusId" | "points"
      >[] = await mongo.db.issues.findMany({
        filter: { parentId: { $in: ids.map((id) => toObjectId(id)) } },
        projection: { parentId: 1, statusId: 1, points: 1 },
      });
      const statuses = await mongo.db.statuses.findMany({
        filter: { _id: { $in: children.map((child) => child.statusId) } },
      });
      const category = new Map(
        statuses.map((status) => [status.id, status.category]),
      );
      return grouped(
        ids,
        children,
        (child) => child.parentId?.toHexString() ?? "",
      ).map((own) =>
        progressOf(
          own.map((child) => ({
            category: category.get(child.statusId.toHexString()) ?? "",
            points: child.points ?? null,
          })),
        ),
      );
    }),
  };
}
