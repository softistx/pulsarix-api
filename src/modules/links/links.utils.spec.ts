import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { ProjectDocument } from "../projects/public";
import { directionOf, ends, isSettled, seenProject } from "./links.utils";

describe("link directions", () => {
  test("each kind reads from both of its ends", () => {
    expect(directionOf("blocks", true)).toBe("blocks");
    expect(directionOf("blocks", false)).toBe("blockedBy");
    expect(directionOf("duplicates", true)).toBe("duplicates");
    expect(directionOf("duplicates", false)).toBe("duplicatedBy");
    expect(directionOf("relatesTo", false)).toBe("relatesTo");
  });

  test("a symmetric kind is stored with its smaller id first", () => {
    const low = new ObjectId("000000000000000000000001");
    const high = new ObjectId("000000000000000000000002");
    expect(ends("relatesTo", high, low)).toEqual({ fromId: low, toId: high });
    expect(ends("blocks", high, low)).toEqual({ fromId: high, toId: low });
  });

  test("only done and cancelled settle a blocker", () => {
    expect(isSettled("done")).toBe(true);
    expect(isSettled("cancelled")).toBe(true);
    expect(isSettled("inProgress")).toBe(false);
    expect(isSettled(undefined)).toBe(false);
  });

  test("the issues of a project the viewer cannot see are not shown", () => {
    const open = { visibility: "organisation" } as ProjectDocument;
    const closed = { visibility: "private" } as unknown as ProjectDocument;
    expect(seenProject(open)).toBe(true);
    expect(seenProject(closed)).toBe(false);
    expect(seenProject(undefined)).toBe(false);
  });
});
