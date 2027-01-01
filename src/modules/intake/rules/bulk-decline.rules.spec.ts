import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { ClientReportDocument } from "../models";
import { refusedDeclines } from "./bulk-decline.rules";

const projectId = new ObjectId();
const report = (state: string) => {
  const _id = new ObjectId();
  return {
    _id,
    id: _id.toHexString(),
    projectId,
    state,
  } as unknown as ClientReportDocument;
};

describe("refusedDeclines", () => {
  test("each refused id on its place, declined and repeats skipped", () => {
    const [a, b, c] = [report("new"), report("accepted"), report("declined")];
    const ids = [a.id, b.id, c.id, a.id, "nope"];
    const result = refusedDeclines(ids, [a, b, c], new Set());
    expect(result.fresh).toEqual([a]);
    expect(result.issues.map((i) => i.path)).toEqual(["ids.1", "ids.4"]);
  });

  test("an archived project is refused", () => {
    const a = report("new");
    const archived = new Set([projectId.toHexString()]);
    const result = refusedDeclines([a.id], [a], archived);
    expect(result.issues[0]?.code).toBe("issues.errors.project-archived");
  });
});
