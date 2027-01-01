import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { fieldsLoaders } from "./fields.data-loader";
import type { FieldsMongo } from "./fields.reads";

describe("fieldsLoaders", () => {
  test("reads the fields of several projects at once, grouped", async () => {
    const [one, two, none] = [new ObjectId(), new ObjectId(), new ObjectId()];
    const rows = [
      { name: "a", projectId: two },
      { name: "b", projectId: one },
      { name: "c", projectId: two },
    ];
    let reads = 0;
    const mongo = {
      db: {
        customFields: {
          findMany: async () => {
            reads++;
            return rows;
          },
        },
        customFieldUses: { findMany: async () => [] },
      },
    } as unknown as FieldsMongo;
    const { byProject } = fieldsLoaders(async () => mongo);
    const found = await Promise.all(
      [one, two, none].map((id) => byProject.load(id.toHexString())),
    );
    expect(found.map((list) => list.map((f) => f.name))).toEqual([
      ["b"],
      ["a", "c"],
      [],
    ]);
    expect(reads).toBe(1);
  });
});
