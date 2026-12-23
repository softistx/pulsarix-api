import { describe, expect, test } from "bun:test";
import { objectKeys, placeIn } from "./attachments.store";
import {
  findOrphans,
  removeOrphans,
  type SweepBucket,
  sweepMinAgeMs,
} from "./attachments.sweep";

const now = new Date("2026-01-10T12:00:00Z");
const old = new Date(now.getTime() - sweepMinAgeMs).toISOString();
const fresh = new Date(now.getTime() - sweepMinAgeMs + 1).toISOString();
const orgA = "a".repeat(24);
const orgB = "b".repeat(24);
const gone = "c".repeat(24);
const file = () => ({ storageKey: crypto.randomUUID(), previewKey: "256" });

type Stored = { key: string; lastModified?: string | undefined };

// An in-memory bucket, two keys a page.
function fakeBucket(objects: Stored[], failing: string[] = []) {
  const deleted: string[] = [];
  const bucket = {
    async list({ cursor }: { cursor?: string | null } = {}) {
      const at = Number(cursor ?? 0);
      return {
        items: objects.slice(at, at + 2).map((o) => ({ ...o, size: 10 })),
        nextCursor: at + 2 < objects.length ? String(at + 2) : null,
      };
    },
    async delete({ key }: { key: string }) {
      if (failing.includes(key)) throw new Error("refused");
      deleted.push(key);
    },
  } as unknown as SweepBucket;
  return { bucket, deleted };
}
const stored = (keys: string[], lastModified = old) =>
  keys.map((key) => ({ key, lastModified }));

describe("findOrphans", () => {
  test("reports the objects no record names, previews included, over every page", async () => {
    const kept = file();
    const lost = file();
    const { bucket, deleted } = fakeBucket(
      stored([...objectKeys(orgA, kept), ...objectKeys(orgA, lost)]),
    );
    const sweep = await findOrphans(
      bucket,
      async () => new Map([[orgA, [kept]]]),
      now,
    );
    expect(sweep.orphans).toEqual(
      objectKeys(orgA, lost).map((key) => ({ key, bytes: 10 })),
    );
    expect(sweep).toMatchObject({ strangers: [], young: 0, unknown: 0 });
    expect(deleted).toEqual([]);
  });

  test("a record names its file in its own organisation only", async () => {
    const kept = file();
    const { bucket } = fakeBucket(stored([placeIn(orgB)(kept.storageKey)]));
    const sweep = await findOrphans(
      bucket,
      async () =>
        new Map([
          [orgA, [kept]],
          [orgB, []],
        ]),
      now,
    );
    expect(sweep.orphans.map((o) => o.key)).toEqual([
      placeIn(orgB)(kept.storageKey),
    ]);
  });

  test("skips an object younger than 24 h, or with no date", async () => {
    const { bucket } = fakeBucket([
      ...stored([placeIn(orgA)(file().storageKey)], fresh),
      { key: placeIn(orgA)(file().storageKey) },
    ]);
    const sweep = await findOrphans(
      bucket,
      async () => new Map([[orgA, []]]),
      now,
    );
    expect(sweep).toMatchObject({ orphans: [], young: 2 });
  });

  test("leaves the keys that are not attachments'", async () => {
    const key = crypto.randomUUID();
    const { bucket } = fakeBucket(
      stored([
        `organisations/${orgA}/report-files/${key}/full`,
        `organisations/${orgA}/attachments/${key}/full.webp`,
        `organisations/${orgA}/attachments/notes.txt`,
        `attachments/${key}`,
      ]),
    );
    const sweep = await findOrphans(
      bucket,
      async () => new Map([[orgA, []]]),
      now,
    );
    expect(sweep).toMatchObject({ orphans: [], strangers: [], unknown: 4 });
  });

  test("reports an organisation the registry lacks apart", async () => {
    const key = placeIn(gone)(file().storageKey);
    const { bucket } = fakeBucket(stored([key]));
    const sweep = await findOrphans(
      bucket,
      async () => new Map([[orgA, []]]),
      now,
    );
    expect(sweep.orphans).toEqual([]);
    expect(sweep.strangers).toEqual([{ key, bytes: 10 }]);
  });

  test("fails when an organisation's records cannot be read", async () => {
    const { bucket } = fakeBucket(stored([placeIn(orgA)(file().storageKey)]));
    const read = async () => {
      throw new Error("database down");
    };
    await expect(findOrphans(bucket, read, now)).rejects.toThrow(
      "database down",
    );
  });
});

describe("removeOrphans", () => {
  test("removes what it is given and counts what refused", async () => {
    const objects = Array.from({ length: 25 }, (_, n) => ({
      key: `k${n}`,
      bytes: 1,
    }));
    const { bucket, deleted } = fakeBucket([], ["k3"]);
    expect(await removeOrphans(bucket, objects)).toEqual({
      removed: 24,
      failed: 1,
    });
    expect(deleted).toHaveLength(24);
  });
});
