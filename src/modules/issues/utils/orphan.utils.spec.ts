import { describe, expect, test } from "bun:test";
import type { IssueDocument } from "../issues.model";
import { orphanGroups, orphanPatch } from "./orphan.utils";

const issue = (type?: string) => ({ type }) as unknown as IssueDocument;

describe("orphanPatch", () => {
  test("a Sub-task becomes a Task, the others only lose the parent", () => {
    expect(orphanPatch(issue("subTask"))).toEqual({
      parentId: null,
      type: "task",
    });
    expect(orphanPatch(issue("story"))).toEqual({ parentId: null });
    expect(orphanPatch(issue())).toEqual({ parentId: null });
  });
});

describe("orphanGroups", () => {
  const child = (_id: string, type?: string) =>
    ({ _id, type }) as unknown as IssueDocument;

  test("groups the children that take the same patch", () => {
    expect(
      orphanGroups([child("a"), child("b", "subTask"), child("c", "bug")]),
    ).toEqual([
      { ids: ["a", "c"] as never, patch: { parentId: null } },
      { ids: ["b"] as never, patch: { parentId: null, type: "task" } },
    ]);
  });
});
