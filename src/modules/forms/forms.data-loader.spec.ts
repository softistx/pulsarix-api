import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { formsLoaders } from "./forms.data-loader";
import type { FormsMongo } from "./forms.registry";

describe("formsLoaders", () => {
  test("reads forms through the links, and versions by id, at once", async () => {
    const [one, none, version, form] = [
      new ObjectId(),
      new ObjectId(),
      new ObjectId(),
      new ObjectId(),
    ];
    let reads = 0;
    const reading = (rows: object[]) => ({
      findMany: async () => {
        reads++;
        return rows;
      },
    });
    const mongo = {
      db: {
        projectForms: reading([{ projectId: one, formId: form }]),
        forms: reading([{ _id: form, name: "a" }]),
        formVersions: reading([{ id: version.toHexString() }]),
      },
    } as unknown as FormsMongo;
    const loaders = formsLoaders(async () => mongo);
    const found = await Promise.all(
      [one, none].map((id) => loaders.byProject.load(id.toHexString())),
    );
    expect(found.map((list) => list.map((f) => f.name))).toEqual([["a"], []]);
    const versions = await Promise.all(
      [version, none].map((id) => loaders.version.load(id.toHexString())),
    );
    expect(versions.map((v) => v?.id ?? null)).toEqual([
      version.toHexString(),
      null,
    ]);
    expect(reads).toBe(3);
  });
});
