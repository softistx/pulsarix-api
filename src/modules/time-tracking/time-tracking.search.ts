import type { ObjectId } from "mongodb";
import type { TimeTrackingMongo } from "./time-tracking.service";

// For each root, its id and those of every issue under it: one read per level
// of the hierarchy for all the roots together.
export async function subtrees(
  mongo: TimeTrackingMongo,
  roots: ObjectId[],
): Promise<string[][]> {
  const children = new Map<string, string[]>();
  const seen = new Set(roots.map((id) => id.toHexString()));
  let level = roots;
  while (level.length > 0) {
    const found = await mongo.db.issues.findMany({
      filter: { parentId: { $in: level } },
    });
    for (const issue of found) {
      const parent = issue.parentId?.toHexString() ?? "";
      children.set(parent, [...(children.get(parent) ?? []), issue.id]);
    }
    const fresh = found.filter((issue) => !seen.has(issue.id));
    for (const issue of fresh) seen.add(issue.id);
    level = fresh.map((issue) => issue._id);
  }
  return roots.map((root) => {
    const tree = new Set([root.toHexString()]);
    // A set walked while it grows: each member's children join it once.
    for (const id of tree) {
      for (const child of children.get(id) ?? []) tree.add(child);
    }
    return [...tree];
  });
}
