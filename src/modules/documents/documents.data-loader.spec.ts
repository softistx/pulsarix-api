import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { documentsLoaders } from "./documents.data-loader";
import type { DocumentsMongo } from "./documents.mongo";

describe("documentsLoaders", () => {
  test("reads the versions by id at once", async () => {
    const [one, none] = [new ObjectId(), new ObjectId()];
    let reads = 0;
    const mongo = {
      db: {
        documentTemplateVersions: {
          findMany: async () => {
            reads++;
            return [{ id: one.toHexString(), number: 1 }];
          },
        },
      },
    } as unknown as DocumentsMongo;
    const loaders = documentsLoaders(async () => mongo);
    const found = await Promise.all(
      [one, none].map((id) => loaders.version.load(id.toHexString())),
    );
    expect(found.map((version) => version?.number ?? null)).toEqual([1, null]);
    expect(reads).toBe(1);
  });

  test("reads the events of several sendings at once, in order", async () => {
    const [one, none] = [new ObjectId(), new ObjectId()];
    const mongo = {
      db: {
        documentEvents: {
          findMany: async () => [
            { sendingId: one, kind: "created" },
            { sendingId: one, kind: "mailed" },
          ],
        },
      },
    } as unknown as DocumentsMongo;
    const loaders = documentsLoaders(async () => mongo);
    const found = await Promise.all(
      [one, none].map((id) => loaders.events.load(id.toHexString())),
    );
    expect(found.map((events) => events.map((event) => event.kind))).toEqual([
      ["created", "mailed"],
      [],
    ]);
  });
});
