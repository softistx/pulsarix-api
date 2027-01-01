import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { TestS3 } from "@softistx/s3/testing";
import { ObjectId } from "mongodb";
import { errorOf, startMediaS3 } from "~/media";
import { askLogo, expectLogo, giveLogo } from "~/public-logo";
import { worldWith } from "~/tracking";

let s3: TestS3;
let world: Awaited<ReturnType<typeof worldWith>>;
beforeAll(async () => {
  const store = await startMediaS3();
  s3 = store.s3;
  world = await worldWith(store.media);
}, 300_000);
afterAll(() => s3?.stop(), 60_000);

const ask = (token: string | null) =>
  askLogo(world.kit.kit.app, "tracking", token);
const codeAt = async (response: Response) => ({
  status: response.status,
  code: (await errorOf(response)).extensions["code"],
});
const notFound = { status: 404, code: "intake.errors.not-found" };

describe("the organisation on the tracking page", () => {
  test("is named with no logo, then serves the one it sets", async () => {
    const { token } = await world.report();
    const before = await world.status(token);
    expect(before["organisation"]).toMatchObject({
      iconName: null,
      hasLogo: false,
    });
    expect((await codeAt(await ask(token))).code).toBe(
      "organisations.errors.logo-not-found",
    );

    const { kit } = world;
    const key = await giveLogo(kit.kit, kit.owner.token, kit.organisation.id);
    const after = await world.status(token);
    expect(after["organisation"]).toMatchObject({ hasLogo: true });
    expect(JSON.stringify(after)).not.toContain(key);
    expect(JSON.stringify(after)).not.toContain(kit.organisation.id);
    await expectLogo(await ask(token));
  });

  test("refuses an erased, forged or missing token alike", async () => {
    const { id, token } = await world.report();
    const elsewhere = new ObjectId().toHexString();
    const forged = token.replace(world.kit.organisation.id, elsewhere);
    for (const secret of [forged, "nothing", null]) {
      expect(await codeAt(await ask(secret))).toEqual(notFound);
    }
    await world.mongo.db.clientReports.update(new ObjectId(id), {
      erasedAt: new Date(),
    });
    expect(await codeAt(await ask(token))).toEqual(notFound);
  });
});
