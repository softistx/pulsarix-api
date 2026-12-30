import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { attachmentsLoaders } from "./attachments.data-loader";
import type { AttachmentsMongo } from "./attachments.service";

describe("attachmentsLoaders", () => {
  const a = new ObjectId();
  const b = new ObjectId();

  test("the counts of N issues are one read", async () => {
    let reads = 0;
    const mongo = {
      db: {
        attachments: {
          raw: {
            aggregate: () => {
              reads += 1;
              return {
                toArray: () => Promise.resolve([{ _id: a, count: 2 }]),
              };
            },
          },
        },
      },
    } as unknown as AttachmentsMongo;
    const { count } = attachmentsLoaders(() => Promise.resolve(mongo));
    const counts = await Promise.all([
      count.load(a.toHexString()),
      count.load(b.toHexString()),
    ]);
    expect(counts).toEqual([2, 0]);
    expect(reads).toBe(1);
  });

  test("without the permission every count is null", async () => {
    const { count } = attachmentsLoaders(() => Promise.resolve(null));
    expect(await count.load(a.toHexString())).toBeNull();
  });
});
