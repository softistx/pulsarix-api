import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  type Attachment,
  attach,
  List,
  s3,
  setup,
  startStore,
  stopStore,
  upload,
  type World,
} from "~/attachments";
import { bucketKeys, errorOf, pdf } from "~/media";
import { maxPerOwner } from "./attachments.kinds";
import { attachmentUpload } from "./attachments.limits";

// Uploads counted per account, refused past `allowed`.
const counts = new Map<string, number>();
let allowed = Number.POSITIVE_INFINITY;

beforeAll(
  () =>
    startStore({
      limits: {
        organisationCreate: {
          consume: async () => ({ allowed: true, retryAfter: 0 }),
        },
        attachmentUpload: {
          async consume({ accountId }) {
            const n = (counts.get(accountId) ?? 0) + 1;
            counts.set(accountId, n);
            return { allowed: n <= allowed, retryAfter: 90_000 };
          },
        },
      },
    }),
  300_000,
);
afterAll(stopStore, 60_000);

const filesOf = async (w: World) => {
  const { attachments } = await w.asOwner.call<{ attachments: Attachment[] }>(
    List,
    { ownerType: "issue", ownerId: w.issue.id },
  );
  return attachments;
};

describe("upload limits", () => {
  test("uploads sent at once do not pass the cap, and a refused one leaves no object", async () => {
    const w = await setup();
    for (let i = 1; i < maxPerOwner; i += 1) {
      await attach(w, w.member.token, "issue", w.issue.id, pdf());
    }
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        upload(w, w.member.token, "issue", w.issue.id, pdf()),
      ),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([
      200, 409, 409, 409, 409,
    ]);
    const files = await filesOf(w);
    expect(files).toHaveLength(maxPerOwner);
    const kept = await bucketKeys(s3, `organisations/${w.organisation.id}/`);
    expect(kept).toHaveLength(maxPerOwner);
  }, 120_000);

  test("an account past its upload limit is refused 429 with the wait, nothing stored", async () => {
    const w = await setup();
    counts.clear();
    allowed = 1;
    await attach(w, w.member.token, "issue", w.issue.id, pdf());
    const refused = await upload(w, w.member.token, "issue", w.issue.id, pdf());
    expect(refused.status).toBe(429);
    const error = await errorOf(refused);
    expect(error.extensions["code"]).toBe("auth.errors.too-many-attempts");
    expect(error.extensions["params"]).toMatchObject({ retryAfter: 90 });
    // Another account is counted on its own.
    await attach(w, w.other.token, "issue", w.issue.id, pdf());
    expect(await filesOf(w)).toHaveLength(2);
    allowed = Number.POSITIVE_INFINITY;
  }, 120_000);

  test("a person attaching several full batches never meets the limit", () => {
    expect(attachmentUpload.limit).toBeGreaterThanOrEqual(5 * maxPerOwner);
  });
});
