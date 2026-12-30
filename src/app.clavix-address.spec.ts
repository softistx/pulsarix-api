import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { alxia } from "@softistx/alxia";
import type { ClavixPrincipal } from "@softistx/alxia-clavix";
import { authApp, uniqueEmail } from "~/auth";
import { invitePerson } from "~/invitations";
import { clavixViewerOf, type MachineReader } from "./config/clavix";
import { clavixWebhookPlugin } from "./config/clavix-webhooks";
import { coreMongo } from "./config/db";
import { AcceptanceService } from "./core/invitations/invitations.acceptance";

const secret = `whsec_${Buffer.from("pulsarix-spec-secret-0123456789").toString("base64")}`;

function emailChanged(sub: string, id: string) {
  const body = JSON.stringify({
    type: "user.emailChanged",
    timestamp: new Date().toISOString(),
    data: { userId: sub },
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

const kit = authApp();
const users = kit.auth.accounts.user;

// A Clavix answering `now()` for every account.
const clavixSays = (
  now: () => { email: string; emailVerified: boolean } | null,
): MachineReader => ({
  user: async () => {
    const answer = now();
    return answer && ({ active: true, name: "X", ...answer } as never);
  },
});

// Delivers one `user.emailChanged` for `sub` to an app whose Clavix is `reader`.
async function deliver(sub: string, id: string, reader: MachineReader) {
  const app = alxia().plugin(
    clavixWebhookPlugin(
      kit.auth,
      { secret },
      { forgetProfile: () => {} },
      () => reader,
    ),
  );
  return (await app.fetch(emailChanged(sub, id))).status;
}

async function account(prefix: string, verified = true) {
  const created = await users.create({
    email: uniqueEmail(prefix),
    name: prefix,
  });
  return verified ? users.setEmailVerified(created, true) : created;
}

const addressOf = async (id: string) => {
  const found = await users.find(id);
  return { email: found?.email, verified: found?.emailVerified };
};

describe("user.emailChanged", () => {
  test("a new verified address is followed, case-folded", async () => {
    const user = await account("was");
    const email = uniqueEmail("now");
    const reader = clavixSays(() => ({
      email: ` ${email.toUpperCase()} `,
      emailVerified: true,
    }));
    expect(await deliver(user.id, "ec_new", reader)).toBe(200);
    expect(await addressOf(user.id)).toEqual({ email, verified: true });
  });

  test("an unverified, unknown or identical address changes nothing", async () => {
    const user = await account("same");
    const answers = [
      { email: uniqueEmail("unproved"), emailVerified: false },
      null,
      { email: user.email.toUpperCase(), emailVerified: true },
    ];
    for (const [index, answer] of answers.entries()) {
      const reader = clavixSays(() => answer);
      expect(await deliver(user.id, `ec_no${index}`, reader)).toBe(200);
    }
    expect(await users.find(user.id)).toMatchObject({
      email: user.email,
      emailVerified: true,
      version: user.version,
    });
  });

  test("an address another account holds is left to it", async () => {
    const holder = await account("holder");
    const user = await account("wants");
    const reader = clavixSays(() => ({
      email: holder.email,
      emailVerified: true,
    }));
    expect(await deliver(user.id, "ec_taken", reader)).toBe(200);
    expect(await addressOf(user.id)).toEqual({
      email: user.email,
      verified: true,
    });
    expect(await addressOf(holder.id)).toEqual({
      email: holder.email,
      verified: true,
    });
  });

  test("an account holding a second factor follows too, and keeps it", async () => {
    const user = await account("factor");
    await users.secondFactor.enroll(user.id);
    const email = uniqueEmail("factor-new");
    const reader = clavixSays(() => ({ email, emailVerified: true }));
    expect(await deliver(user.id, "ec_factor", reader)).toBe(200);
    expect(await addressOf(user.id)).toEqual({ email, verified: true });
  });

  test("an account holding a second factor keeps a taken address too", async () => {
    const holder = await account("held");
    const user = await account("factor-wants");
    await users.secondFactor.enroll(user.id);
    const reader = clavixSays(() => ({
      email: holder.email,
      emailVerified: true,
    }));
    expect(await deliver(user.id, "ec_factor_taken", reader)).toBe(200);
    expect((await addressOf(user.id)).email).toBe(user.email);
    expect((await addressOf(holder.id)).email).toBe(holder.email);
  });

  test("a Clavix outage is not acknowledged, the retry follows", async () => {
    const user = await account("retry");
    const email = uniqueEmail("retry-new");
    let down = true;
    const reader = clavixSays(() => {
      if (down) throw new Error("down");
      return { email, emailVerified: true };
    });
    expect(await deliver(user.id, "ec_retry", reader)).toBe(500);
    expect((await addressOf(user.id)).email).toBe(user.email);
    down = false;
    expect(await deliver(user.id, "ec_retry", reader)).toBe(200);
    expect(await addressOf(user.id)).toEqual({ email, verified: true });
  });

  test("an invitation to the new address is accepted afterwards", async () => {
    const invite = await invitePerson(kit);
    const user = await account("before");
    const reader = clavixSays(() => ({
      email: invite.email,
      emailVerified: true,
    }));
    const viewerOf = clavixViewerOf(kit.auth, () => reader);
    const viewer = async () => {
      const found = await viewerOf({
        subject: user.id,
        claims: {},
      } as unknown as ClavixPrincipal);
      if (!found) throw new Error("no viewer");
      return found;
    };
    const acceptance = new AcceptanceService(coreMongo, kit.auth);
    await expect(
      acceptance.accept(invite.token, await viewer()),
    ).rejects.toThrow();
    expect(await deliver(user.id, "ec_invite", reader)).toBe(200);
    expect(await acceptance.accept(invite.token, await viewer())).toMatchObject(
      {
        linked: true,
      },
    );
  });
});

describe("the first request after a change", () => {
  test("an unverified account, read at Clavix anyway, follows without an event", async () => {
    const user = await account("first", false);
    const email = uniqueEmail("first-new");
    const reader = clavixSays(() => ({ email, emailVerified: true }));
    const viewer = await clavixViewerOf(
      kit.auth,
      () => reader,
    )({ subject: user.id, claims: {} } as unknown as ClavixPrincipal);
    expect(viewer).toMatchObject({ email, emailVerified: true });
    expect(await addressOf(user.id)).toEqual({ email, verified: true });
  });
});
