import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  Cancel,
  deliver,
  type SendingsWorld,
  send,
  signerAsks,
  signingLimit,
  startSendings,
  stop,
} from "~/document-sendings";
import { errorOf } from "~/media";
import { askLogo, expectLogo, giveLogo } from "~/public-logo";

let world: SendingsWorld;
beforeAll(async () => {
  world = await startSendings();
}, 300_000);
afterAll(() => stop(world?.s3), 60_000);

async function linked() {
  const sending = await send(world, "fr");
  const { token } = await deliver(world, sending.id);
  return { sending, token };
}
const ask = (token: string | null) => askLogo(world.kit.app, "signing", token);
const open = (token: string) => signerAsks(world, "open", { token });
const codeAt = async (response: Response) => ({
  status: response.status,
  code: (await errorOf(response)).extensions["code"],
});
const notFound = { status: 404, code: "documents.errors.link-not-found" };

describe("the organisation on the signer's page", () => {
  test("is named with no logo, then serves the one it sets", async () => {
    const { token } = await linked();
    expect((await open(token)).data?.["organisation"]).toEqual({
      name: "North Star",
      iconName: null,
      hasLogo: false,
    });
    expect((await codeAt(await ask(token))).code).toBe(
      "organisations.errors.logo-not-found",
    );

    await giveLogo(world.kit, world.owner.token, world.organisation.id);
    expect((await open(token)).data?.["organisation"]).toMatchObject({
      hasLogo: true,
    });
    await expectLogo(await ask(token));
  });

  test("stays on a declined link, as the page does", async () => {
    const { token } = await linked();
    await signerAsks(world, "decline", { token });
    expect((await open(token)).data?.["state"]).toBe("declined");
    await expectLogo(await ask(token));
  });

  test("refuses a cancelled, forged or missing token alike", async () => {
    const { sending, token } = await linked();
    const forged = token.replace(
      world.organisation.id,
      world.other.organisation.id,
    );
    for (const secret of [forged, "nothing", null]) {
      expect(await codeAt(await ask(secret))).toEqual(notFound);
    }
    await world.as.call(Cancel, { id: sending.id });
    expect(await codeAt(await ask(token))).toEqual(notFound);
  });

  test("counts the address as the page does", async () => {
    const { token } = await linked();
    signingLimit.left = 0;
    const refused = await ask(token);
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("60");
    signingLimit.left = Number.POSITIVE_INFINITY;
  });
});
