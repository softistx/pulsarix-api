import { type IssueDocument, typeOf } from "../issues.model";

// What a child keeps when its parent is deleted: no parent, and a Sub-task
// (which must have one) becomes a Task.
export function orphanPatch(child: IssueDocument): {
  parentId: null;
  type?: "task";
} {
  return typeOf(child) === "subTask"
    ? { parentId: null, type: "task" }
    : { parentId: null };
}

// The children that take the same patch, so each patch is one write.
export function orphanGroups(children: IssueDocument[]) {
  const groups = Map.groupBy(children, (child) => typeOf(child) === "subTask");
  return [...groups.values()].map((group) => ({
    ids: group.map((child) => child._id),
    patch: orphanPatch(group[0] as IssueDocument),
  }));
}
