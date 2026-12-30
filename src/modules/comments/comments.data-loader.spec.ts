import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { commentsLoaders } from "./comments.data-loader";
import { registerCommentSource } from "./comments.sources";
import type { CommentsMongo } from "./comments.types";

describe("commentsLoaders", () => {
  const a = new ObjectId();
  const b = new ObjectId();

  test("the counts of N issues are one read, a source's entries added", async () => {
    let reads = 0;
    const mongo = {
      db: {
        comments: {
          raw: {
            aggregate: () => {
              reads += 1;
              return {
                toArray: () => Promise.resolve([{ _id: a, count: 2 }]),
              };
            },
          },
        },
        // What a source registered by another spec file may read.
        clientReportLinks: { findMany: () => Promise.resolve([]) },
        clientReports: { findMany: () => Promise.resolve([]) },
      },
    } as unknown as CommentsMongo;
    const remove = registerCommentSource({
      entries: () => Promise.resolve([]),
      counts: () => Promise.resolve(new Map([[a.toHexString(), 3]])),
    });
    try {
      const { count } = commentsLoaders(() => Promise.resolve(mongo));
      const counts = await Promise.all([
        count.load(a.toHexString()),
        count.load(b.toHexString()),
      ]);
      expect(counts).toEqual([5, 0]);
      expect(reads).toBe(1);
    } finally {
      remove();
    }
  });

  test("without the permission every count is null", async () => {
    const { count } = commentsLoaders(() => Promise.resolve(null));
    expect(await count.load(a.toHexString())).toBeNull();
  });
});
