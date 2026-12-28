import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { TestS3 } from "@softistx/s3/testing";
import { authApp, memberWith, ownerWithOrganisation, signedUp } from "~/auth";
import { codeOf } from "~/http";
import { bucketKeys, call, errorOf, png, startMediaS3, svg } from "~/media";

let s3: TestS3;
let kit: ReturnType<typeof authApp>;

beforeAll(async () => {
  const store = await startMediaS3();
  s3 = store.s3;
  kit = authApp({ media: store.media });
}, 300_000);
afterAll(async () => {
  await s3.stop();
}, 60_000);

const Update = `mutation($input: UpdateOrganisationInput!) {
  updateOrganisation(input: $input) { logoKey iconName }
}`;

type Owned = Awaited<ReturnType<typeof ownerWithOrganisation>>;

const folderOf = ({ organisation }: Owned) =>
  `organisations/${organisation.id}/logos/`;

const put = (
  { owner, organisation }: Owned,
  body: Uint8Array<ArrayBuffer> = png(64, 64),
  type = "image/png",
  token = owner.token,
) =>
  call(kit.app, "/media/logos", {
    method: "PUT",
    token,
    organisation: organisation.id,
    headers: { "content-type": type },
    body,
  });

const uploaded = async (owned: Owned) => {
  const response = await put(owned);
  expect(response.status).toBe(200);
  return ((await response.json()) as { key: string }).key;
};

const update = (owned: Owned, input: Record<string, unknown>) =>
  kit
    .client(owned.owner.token, { organisation: owned.organisation.id })
    .attempt<{
      updateOrganisation: { logoKey: string | null; iconName: string | null };
    }>(Update, { input });

const read = (key: string, token: string | null) =>
  call(kit.app, `/media/logos/${key}`, { token });

describe("an organisation's logo", () => {
  test("is uploaded, set, read by its members alone, then replaced and removed", async () => {
    const owned = await ownerWithOrganisation(kit);
    const first = await uploaded(owned);
    // Carried by no organisation yet: nothing to read.
    expect((await read(first, owned.owner.token)).status).toBe(404);
    const set = await update(owned, { logoKey: first });
    expect(set.data?.updateOrganisation.logoKey).toBe(first);

    const served = await read(first, owned.owner.token);
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/png");

    // No x-organization-id on a read: membership of the owner is what counts.
    const elsewhere = await ownerWithOrganisation(kit, "Elsewhere");
    expect((await read(first, elsewhere.owner.token)).status).toBe(404);
    expect((await read(first, null)).status).toBe(401);
    const viewer = await memberWith(
      kit,
      owned.organisation.id,
      owned.owner.token,
      "viewer",
    );
    expect((await read(first, viewer.token)).status).toBe(200);

    const second = await uploaded(owned);
    await update(owned, { logoKey: second });
    expect(await bucketKeys(s3, folderOf(owned))).toEqual([
      `${folderOf(owned)}${second}`,
    ]);

    const symbol = await update(owned, { iconName: "fas/solid/bug" });
    expect(symbol.data?.updateOrganisation).toEqual({
      logoKey: null,
      iconName: "fas/solid/bug",
    });
    expect(await bucketKeys(s3, folderOf(owned))).toEqual([]);

    const none = await update(owned, { iconName: null });
    expect(none.data?.updateOrganisation.iconName).toBeNull();
  }, 60_000);

  test("takes only a key uploaded for this organisation, and one mark", async () => {
    const owned = await ownerWithOrganisation(kit);
    const other = await ownerWithOrganisation(kit, "Other");
    const foreign = await uploaded(other);
    for (const logoKey of [foreign, "../x"]) {
      const refused = await update(owned, { logoKey });
      expect(codeOf(refused)).toBe("organisations.errors.logo-not-found");
    }
    const both = await update(owned, {
      logoKey: foreign,
      iconName: "fas/solid/bug",
    });
    expect(codeOf(both)).toBe("organisations.errors.logo-and-icon");
    const bad = await update(owned, { iconName: "bug" });
    expect(codeOf(bad)).toBe("validation.errors.invalid-input");
  }, 60_000);

  test("is uploaded by who manages the organisation, within types and size", async () => {
    const owned = await ownerWithOrganisation(kit);
    const member = await memberWith(
      kit,
      owned.organisation.id,
      owned.owner.token,
      "member",
    );
    const stranger = await signedUp(kit);
    for (const token of [member.token, stranger.token]) {
      const response = await put(owned, png(8, 8), "image/png", token);
      expect([403, 404]).toContain(response.status);
    }
    const wrong = await put(owned, svg(), "image/svg+xml");
    expect(wrong.status).toBe(415);
    expect((await errorOf(wrong)).extensions["code"]).toBe(
      "organisations.errors.logo-unsupported-type",
    );
    const large = new Uint8Array(1024 * 1024 + 1);
    large.set(png(8, 8));
    expect((await put(owned, large)).status).toBe(413);
    expect(await bucketKeys(s3, folderOf(owned))).toEqual([]);
  }, 60_000);

  test("answers 503 without a file store", async () => {
    const down = authApp({ media: undefined });
    const owned = await ownerWithOrganisation(down);
    const response = await call(down.app, "/media/logos", {
      method: "PUT",
      token: owned.owner.token,
      organisation: owned.organisation.id,
      headers: { "content-type": "image/png" },
      body: png(8, 8),
    });
    expect(response.status).toBe(503);
    expect((await errorOf(response)).extensions["code"]).toBe(
      "organisations.errors.logo-unavailable",
    );
  });
});
