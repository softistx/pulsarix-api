import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { TestS3 } from "@softistx/s3/testing";
import { errorOf, startMediaS3 } from "~/media";
import {
  type LinkKit,
  linkKit,
  linkOp,
  RENEW_LINK,
  setLink,
} from "~/public-link";
import { askLogo, expectLogo, giveLogo } from "~/public-logo";

let s3: TestS3;
let world: LinkKit;
let other: LinkKit;
beforeAll(async () => {
  const store = await startMediaS3();
  s3 = store.s3;
  world = await linkKit({ media: store.media });
  other = await linkKit({ media: store.media });
}, 300_000);
afterAll(() => s3?.stop(), 60_000);

const page = async ({ kit, link }: LinkKit) => {
  const { body } = await linkOp(kit, "publicFormLink", { key: link.key });
  return body?.data?.["publicFormLink"] as Record<string, unknown>;
};
const ask = (
  key: string | null,
  init: Parameters<typeof askLogo>[3] = {},
  app = world.kit.kit.app,
) => askLogo(app, "link", key, init);
const codeAt = async (response: Response) => ({
  status: response.status,
  code: (await errorOf(response)).extensions["code"],
});
const unknownKey = { status: 404, code: "intake.errors.unknown-key" };

describe("the organisation on a form's public link", () => {
  test("is named with no logo, then serves the one it sets", async () => {
    const before = await page(world);
    expect(before["organisation"]).toEqual({
      name: before["organisationName"],
      iconName: null,
      hasLogo: false,
    });
    expect(await codeAt(await ask(world.link.key))).toEqual({
      status: 404,
      code: "organisations.errors.logo-not-found",
    });

    const { kit } = world;
    const key = await giveLogo(kit.kit, kit.owner.token, kit.organisation.id);
    const after = await page(world);
    expect(after["organisation"]).toMatchObject({ hasLogo: true });
    expect(JSON.stringify(after)).not.toContain(key);
    expect(JSON.stringify(after)).not.toContain(kit.organisation.id);
    await expectLogo(await ask(world.link.key));
    const head = await ask(world.link.key, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
  });

  test("another organisation's link shows its own face, never this one", async () => {
    const theirs = await ask(other.link.key, {}, other.kit.kit.app);
    expect(theirs.status).toBe(404);
  });

  test("is refused to a browser, without the client header or by POST", async () => {
    const browser = await ask(world.link.key, {
      headers: { origin: "https://ui.pulsarix.test" },
    });
    expect(browser.status).toBe(403);
    const bare = await ask(world.link.key, {
      headers: { "x-pulsarix-client": "" },
    });
    expect((await codeAt(bare)).code).toBe(
      "auth.errors.client-header-required",
    );
    const posted = await ask(world.link.key, { method: "POST" });
    expect(posted.status).toBe(405);
    expect(posted.headers.get("allow")).toBe("GET, HEAD");
  });

  test("stays on a link turned off, as the page does", async () => {
    await setLink(world.kit, world.form.id, false);
    const closed = await page(world);
    expect(closed).toMatchObject({
      open: false,
      organisation: { hasLogo: true },
    });
    await expectLogo(await ask(world.link.key));
    await setLink(world.kit, world.form.id);
  });

  test("refuses a renewed, unknown or missing key alike", async () => {
    const { kit, form, link } = world;
    await kit.asOwner.call(RENEW_LINK, {
      projectId: kit.project.id,
      formId: form.id,
    });
    for (const key of [link.key, `fl_live_${"0".repeat(24)}`, "x", null]) {
      expect(await codeAt(await ask(key))).toEqual(unknownKey);
    }
  });
});
