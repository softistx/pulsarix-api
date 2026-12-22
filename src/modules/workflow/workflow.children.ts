import type { ObjectId } from "mongodb";
import type { WorkflowMongo } from "./workflow.service";

// The hex ids, among `parentIds`, of the issues with a child in a status that
// is neither done nor cancelled.
export async function withOpenChildren(
  mongo: WorkflowMongo,
  parentIds: readonly ObjectId[],
): Promise<Set<string>> {
  const children = await mongo.db.issues.findMany({
    filter: { parentId: { $in: [...parentIds] } },
  });
  if (children.length === 0) return new Set();
  const closed = await mongo.db.statuses.findMany({
    filter: {
      _id: { $in: children.map((child) => child.statusId) },
      category: { $in: ["done", "cancelled"] },
    },
  });
  const done = new Set(closed.map((status) => status.id));
  return new Set(
    children
      .filter((child) => !done.has(child.statusId.toHexString()))
      .flatMap((child) => child.parentId?.toHexString() ?? []),
  );
}
