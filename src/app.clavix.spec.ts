import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { alxia } from "@softistx/alxia";
import { authApp, uniqueEmail } from "~/auth";
import { createApp } from "./app";
import { clavixWebhookPlugin } from "./config/clavix-webhooks";
import { clientHeader } from "./http/csrf";

// A Standard Webhooks delivery of a Clavix user event, signed with `secret`.
function delivery(secret: string, type: string, userId: string, id: string) {
  const body = JSON.stringify({
    type,
    timestamp: new Date().toISOString(),
    data: { userId },
  });
  const stamp = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const signature = createHmac("sha256", key)
    .update(`${id}.${stamp}.${body}`)
    .digest("base64");
  return new Request("https://api.pulsarix.test/webhooks/clavix", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "webhook-id": id,
      "webhook-timestamp": stamp,
      "webhook-signature": `v1,${signature}`,
    },
    body,
  });
}

const secret = `whsec_${Buffer.from("pulsarix-spec-secret-0123456789").toString("base64")}`;

describe("the Clavix webhook route", () => {
  const kit = authApp();
  const { auth } = kit;

  test("without a secret the path is unrouted", async () => {
    const response = await createApp({ auth }).fetch(
      delivery(secret, "user.disabled", Bun.randomUUIDv7(), "msg_none"),
    );
    expect(response.status).toBe(404);
  });

  test("a signed disable and enable switch the local account, a bad signature is refused", async () => {
    const app = createApp({ auth, webhookSecret: { secret } });
    const user = await auth.accounts.user.create({
      email: uniqueEmail("wh"),
      name: "Hook",
    });
    const send = (type: string, id: string) =>
      app.fetch(delivery(secret, type, user.id, id));
    expect((await send("user.disabled", "msg_1")).status).toBeLessThan(300);
    expect((await auth.accounts.user.find(user.id))?.active).toBe(false);
    expect((await send("user.enabled", "msg_2")).status).toBeLessThan(300);
    expect((await auth.accounts.user.find(user.id))?.active).toBe(true);
    expect((await send("user.deleted", "msg_3")).status).toBeLessThan(300);
    expect((await auth.accounts.user.find(user.id))?.active).toBe(false);

    const forged = delivery(secret, "user.enabled", user.id, "msg_4");
    forged.headers.set("webhook-signature", "v1,AAAA");
    expect((await app.fetch(forged)).status).toBeGreaterThanOrEqual(400);
    expect((await auth.accounts.user.find(user.id))?.active).toBe(false);
  });
});

describe("the Clavix profile events", () => {
  const kit = authApp();
  const { auth } = kit;

  test("each one only drops the cached profile and writes nothing", async () => {
    const user = await auth.accounts.user.create({
      email: uniqueEmail("pe"),
      name: "Pat Old",
    });
    const forgotten: string[] = [];
    const app = alxia().plugin(
      clavixWebhookPlugin(
        auth,
        { secret },
        {
          forgetProfile: (sub) => {
            forgotten.push(sub);
          },
        },
        () => ({ user: async () => null }),
      ),
    );
    const send = (type: string, id: string) =>
      app.fetch(delivery(secret, type, user.id, id));

    expect((await send("user.profileUpdated", "msg_p1")).status).toBe(200);
    expect((await send("user.avatarChanged", "msg_p2")).status).toBe(200);
    expect((await send("user.avatarRemoved", "msg_p3")).status).toBe(200);
    expect(forgotten).toEqual([user.id, user.id, user.id]);
    expect(await auth.accounts.user.find(user.id)).toMatchObject({
      name: "Pat Old",
    });
  });
});

describe("webhook replays", () => {
  const kit = authApp();
  const { auth } = kit;

  test("a replayed delivery id changes nothing", async () => {
    const app = createApp({ auth, webhookSecret: { secret } });
    const user = await auth.accounts.user.create({
      email: uniqueEmail("rp"),
      name: "Replay",
    });
    await app.fetch(delivery(secret, "user.disabled", user.id, "msg_r1"));
    await auth.accounts.user.setActive(user.id, true);
    await app.fetch(delivery(secret, "user.disabled", user.id, "msg_r1"));
    expect((await auth.accounts.user.find(user.id))?.active).toBe(true);
  });
});

describe("the viewer of /graphql", () => {
  test("a request with no Clavix token is anonymous, a janus bearer is no credential", async () => {
    const kit = authApp();
    const app = createApp({ auth: kit.auth });
    const asked = (headers: Record<string, string> = {}) =>
      app.fetch(
        new Request("https://api.pulsarix.test/graphql", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            [clientHeader]: "spec",
            ...headers,
          },
          body: JSON.stringify({ query: "{ viewer { id } }" }),
        }),
      );
    const anonymous = await asked();
    expect(
      (await anonymous.json()) as { data: { viewer: unknown } },
    ).toMatchObject({
      data: { viewer: null },
    });
    const bearer = await asked({ authorization: "Bearer not-a-clavix-token" });
    expect(bearer.status).toBe(401);
  });
});
