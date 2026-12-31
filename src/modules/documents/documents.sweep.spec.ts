import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { authApp, ownerWithOrganisation } from "~/auth";
import { tenancy } from "../../config/db";
import { SYSTEM_ACTOR } from "../../core/shared/actors";
import type { SweepBucket } from "../../core/shared/orphan-sweep";
import type { DocumentsMongo } from "./documents.mongo";
import {
  documentHolderKeys,
  findDocumentOrphans,
  removeDocumentOrphans,
} from "./documents.sweep";

const org = "0123456789abcdef01234567";
const other = "76543210fedcba9876543210";
const now = new Date("2026-12-31T12:00:00Z");
const old = new Date("2026-12-29T12:00:00Z");
const recent = new Date("2026-12-31T10:00:00Z");

// An in-memory bucket, two objects a page.
function fakeBucket(objects: Map<string, Date>) {
  const bucket = {
    list: async ({ cursor }: { cursor?: string | null }) => {
      const all = [...objects.keys()].sort();
      const at = Number(cursor ?? 0);
      return {
        items: all
          .slice(at, at + 2)
          .map((key) => ({ key, size: 1, lastModified: objects.get(key) })),
        nextCursor: at + 2 < all.length ? String(at + 2) : null,
      };
    },
    delete: async ({ key }: { key: string }) => {
      objects.delete(key);
    },
  } as unknown as SweepBucket;
  return bucket;
}

const key = () => crypto.randomUUID();
const at = (id: string, file: string) =>
  `organisations/${id}/documents/${file}`;
const held = (keys: string[]) => async () => new Map([[org, keys]]);

describe("findDocumentOrphans", () => {
  test("removes only an old file of its own that nothing holds", async () => {
    const [kept, orphan, young] = [key(), key(), key()];
    const untouched = [
      at(other, key()),
      `organisations/${org}/attachments/${key()}`,
      `organisations/${org}/documents/${key()}/256.webp`,
      `organisations/${org}/documents/notes.pdf`,
    ];
    const objects = new Map([
      [at(org, kept), old],
      [at(org, orphan), old],
      [at(org, young), recent],
      ...untouched.map((k) => [k, old] as const),
    ]);
    const bucket = fakeBucket(objects);

    const sweep = await findDocumentOrphans(bucket, held([kept]), now);
    expect(sweep.orphans.map((o) => o.key)).toEqual([at(org, orphan)]);
    expect(sweep.young).toBe(1);
    expect(sweep.unknown).toBe(3);
    expect(sweep.strangers.map((o) => o.key)).toEqual([untouched[0] as string]);

    await removeDocumentOrphans(bucket, sweep.orphans, held([kept]));
    expect([...objects.keys()].sort()).toEqual(
      [at(org, kept), at(org, young), ...untouched].sort(),
    );
  });

  test("removes nothing when the holders cannot be read", async () => {
    const objects = new Map([[at(org, key()), old]]);
    const bucket = fakeBucket(objects);
    const failing = async () => {
      throw new Error("database down");
    };
    await expect(findDocumentOrphans(bucket, failing, now)).rejects.toThrow(
      "database down",
    );
    const orphans = [...objects.keys()].map((k) => ({ key: k, bytes: 1 }));
    await expect(
      removeDocumentOrphans(bucket, orphans, failing),
    ).rejects.toThrow("database down");
    expect(objects.size).toBe(1);
  });
});

describe("removeDocumentOrphans", () => {
  test("keeps a file taken since it was found, or no longer read", async () => {
    const [taken, free] = [key(), key()];
    const objects = new Map([
      [at(org, taken), old],
      [at(org, free), old],
      [at(other, key()), old],
    ]);
    const orphans = [...objects.keys()].map((k) => ({ key: k, bytes: 1 }));
    expect(
      await removeDocumentOrphans(fakeBucket(objects), orphans, held([taken])),
    ).toEqual({ removed: 1, failed: 0, kept: 2 });
    expect(objects.has(at(org, free))).toBe(false);
    expect(objects.size).toBe(2);
  });
});

describe("documentHolderKeys", () => {
  test("reads templates, versions and signed sendings", async () => {
    const kit = authApp();
    const { organisation } = await ownerWithOrganisation(kit);
    const mongo = (await tenancy.databaseOf(organisation.id)).as(
      SYSTEM_ACTOR,
    ) as unknown as DocumentsMongo;
    const [draft, source, fillable, signed] = [key(), key(), key(), key()];
    const templateId = new ObjectId();
    await mongo.db.documentTemplates.create({
      name: "Lease",
      sourceKey: draft,
      pageCount: 1,
      archivedAt: now,
    });
    await mongo.db.documentTemplateVersions.create({
      templateId,
      number: 1,
      sourceKey: source,
      sourceSha256: "0",
      pageCount: 1,
      fields: [],
      fillableKey: fillable,
      publishedAt: now,
      publishedBy: "someone",
    });
    const sending = {
      templateId,
      versionId: new ObjectId(),
      versionNumber: 1,
      documentName: "Lease",
      signers: [{ name: "Ann", email: "ann@example.test", language: "en" }],
      mailNo: 1,
      sentAt: now,
      expiresAt: now,
    };
    await mongo.db.documentSendings.create({
      ...sending,
      state: "signed",
      signedFileKey: signed,
    });
    await mongo.db.documentSendings.create({ ...sending, state: "sent" });

    expect((await documentHolderKeys(mongo)).sort()).toEqual(
      [draft, source, fillable, signed].sort(),
    );
  }, 60_000);
});
