import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import {
  type Attachment,
  attach,
  List,
  media,
  s3,
  setup,
  startStore,
  stopStore,
  upload,
  type World,
} from "~/attachments";
import { authApp } from "~/auth";
import { bucketKeys, call, errorOf, pdf, png } from "~/media";
import { AttachmentsService } from "./attachments.service";
import { createMedia } from "./attachments.store";
import { findOrphans, removeOrphans } from "./attachments.sweep";

beforeAll(startStore, 300_000);
afterAll(stopStore, 60_000);

const listed = async (w: World) =>
  (
    await w.asOwner.call<{ attachments: Attachment[] }>(List, {
      ownerType: "issue",
      ownerId: w.issue.id,
    })
  ).attachments;

describe("a failing store", () => {
  test("a record step that fails leaves no object and no record", async () => {
    const w = await setup();
    const record = spyOn(
      AttachmentsService.prototype,
      "record",
    ).mockRejectedValueOnce(new Error("the database went away"));
    try {
      const response = await upload(
        w,
        w.member.token,
        "issue",
        w.issue.id,
        png(64, 64),
        { type: "image/png" },
      );
      expect(response.status).toBe(500);
      expect(record).toHaveBeenCalledTimes(1);
    } finally {
      record.mockRestore();
    }
    const prefix = `organisations/${w.organisation.id}/`;
    expect(await bucketKeys(s3, prefix)).toEqual([]);
    expect(await listed(w)).toEqual([]);
  }, 60_000);

  test("an unreachable bucket is a 503, on an upload and on a read", async () => {
    const w = await setup();
    const stored = await attach(w, w.member.token, "issue", w.issue.id, pdf());
    // Nothing listens on port 1.
    const down = authApp({
      media: createMedia({
        bucket: "pulsarix-media",
        endpoint: "http://127.0.0.1:1",
        accessKeyId: "key",
        secretAccessKey: "secret",
      }),
    });
    const query = new URLSearchParams({
      ownerType: "issue",
      ownerId: w.issue.id,
      fileName: "file",
    });
    const put = await call(down.app, `/media/attachments?${query}`, {
      method: "PUT",
      token: w.member.token,
      organisation: w.organisation.id,
      headers: { "content-type": "application/pdf" },
      body: pdf() as unknown as BodyInit,
    });
    const get = await call(down.app, `/media/attachments/${stored.key}`, {
      token: w.member.token,
      organisation: w.organisation.id,
    });
    for (const response of [put, get]) {
      expect(response.status).toBe(503);
      expect((await errorOf(response)).extensions["code"]).toBe(
        "attachments.errors.unavailable",
      );
    }
    expect((await listed(w)).map((a) => a.id)).toEqual([stored.id]);
  }, 60_000);
});

// The sweep over a real S3 listing (dates and sizes as the store answers them).
describe("the sweep on the store", () => {
  test("removes an object with no record once it is a day old", async () => {
    const w = await setup();
    await attach(w, w.member.token, "issue", w.issue.id, pdf());
    const id = w.organisation.id;
    const orphan = `organisations/${id}/attachments/${crypto.randomUUID()}`;
    await media.bucket.put({ key: orphan }, pdf());
    const records = async () => new Map([[id, []]]);

    const early = await findOrphans(media.bucket, records);
    expect(early.orphans).toEqual([]);
    const later = new Date(Date.now() + 25 * 60 * 60 * 1000);
    const sweep = await findOrphans(media.bucket, records, later);
    expect(sweep.orphans.map((o) => o.key)).toContain(orphan);
    expect(sweep.orphans.every((o) => o.bytes > 0)).toBe(true);
    await removeOrphans(media.bucket, sweep.orphans);
    expect(await bucketKeys(s3, `organisations/${id}/`)).toEqual([]);
  }, 60_000);
});
