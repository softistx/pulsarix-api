import { describe, expect, test } from "bun:test";
import type { ClavixPrincipal } from "@softistx/alxia-clavix";
import { CLAVIX_USERS_READ_SCOPE } from "@softistx/alxia-clavix/machine";
import { authApp, uniqueEmail } from "~/auth";
import { requireJanusSession } from "../core/access/guards";
import {
  authenticatedAtOf,
  clavixRoutes,
  clavixViewerOf,
  secondFactorOf,
} from "./clavix";

const principalOf = (
  subject: string,
  claims: Record<string, unknown> = {},
): ClavixPrincipal =>
  ({ issuer: "https://clavix.test", subject, scopes: [], claims }) as never;

const kit = authApp();
// A Clavix that knows no account: enough for a janus account to be the viewer.
const never = () => ({ user: async () => null });
const remoteOf = (id: string, over: Record<string, unknown> = {}) =>
  ({
    id,
    email: "x@pulsarix.test",
    name: "X",
    active: true,
    emailVerified: false,
    ...over,
  }) as never;

describe("what the token says", () => {
  test("auth_time is the sign-in time, absent when missing", () => {
    expect(authenticatedAtOf(principalOf("s", { auth_time: 100 }))).toEqual(
      new Date(100_000),
    );
    expect(authenticatedAtOf(principalOf("s"))).toBeNull();
  });

  test("only an amr second factor counts", () => {
    expect(secondFactorOf(principalOf("s", { amr: ["pwd", "otp"] }))).toBe(
      true,
    );
    expect(secondFactorOf(principalOf("s", { amr: ["passkey"] }))).toBe(true);
    expect(secondFactorOf(principalOf("s", { amr: ["pwd"] }))).toBe(false);
    expect(secondFactorOf(principalOf("s"))).toBe(false);
  });

  test("only /graphql and /media read a Clavix token", () => {
    const at = (path: string) =>
      clavixRoutes(new Request(`https://api.test${path}`));
    expect(at("/graphql")).toBe(true);
    expect(at("/media/x")).toBe(true);
    expect(at("/public/graphql")).toBe(false);
    expect(at("/webhooks/clavix")).toBe(false);
  });
});

describe("clavixViewerOf", () => {
  const viewerOf = clavixViewerOf(kit.auth, never);

  test("a janus account is the viewer, without a janus session", async () => {
    const user = await kit.auth.accounts.user.create({
      email: uniqueEmail("cv"),
      name: "Cleo",
    });
    const viewer = await viewerOf(principalOf(user.id, { auth_time: 50 }));
    expect(viewer).toMatchObject({
      id: user.id,
      email: user.email,
      sessionId: null,
      sessionExpiresAt: null,
      hasSecondFactor: false,
      secondFactorToRenew: false,
      authenticatedAt: new Date(50_000),
    });
  });

  test("the token's profile claims are stored, an absent claim clears nothing", async () => {
    const user = await kit.auth.accounts.user.create({
      email: uniqueEmail("pr"),
      name: "Prof",
    });
    const first = await viewerOf(
      principalOf(user.id, {
        given_name: "Ada",
        family_name: "Lovelace",
        locale: "fr-CA",
        picture: "https://media.clavix.test/a.png",
      }),
    );
    expect(first).toMatchObject({
      givenName: "Ada",
      familyName: "Lovelace",
      profileLocale: "fr-CA",
      locale: "fr",
      hasPicture: true,
    });
    const stored = await kit.auth.accounts.user.find(user.id);
    expect(stored?.picture).toBe("https://media.clavix.test/a.png");
    // A token without the claims leaves the profile as it is.
    expect(await viewerOf(principalOf(user.id))).toMatchObject({
      givenName: "Ada",
      hasPicture: true,
    });
  });

  test("a first sight stores the profile Clavix has of the user", async () => {
    const sub = Bun.randomUUIDv7();
    const viewer = await clavixViewerOf(kit.auth, () => ({
      user: async () =>
        remoteOf(sub, {
          email: uniqueEmail("fp"),
          givenName: "Grace",
          familyName: "Hopper",
          locale: "en-US",
          picture: "https://media.clavix.test/g.png",
        }),
    }))(principalOf(sub));
    expect(viewer).toMatchObject({
      givenName: "Grace",
      familyName: "Hopper",
      profileLocale: "en-US",
      hasPicture: true,
    });
  });

  test("a deactivated account has no viewer", async () => {
    const user = await kit.auth.accounts.user.create({
      email: uniqueEmail("off"),
      name: "Off",
    });
    await kit.auth.accounts.user.setActive(user.id, false);
    expect(await viewerOf(principalOf(user.id))).toBeNull();
  });

  test("an account first seen at Clavix is made from the machine read, with the sub as id", async () => {
    const sub = Bun.randomUUIDv7();
    const email = uniqueEmail("new");
    const first = clavixViewerOf(kit.auth, () => ({
      user: async () =>
        ({ id: sub, email, name: "Newcomer", active: true }) as never,
    }));
    const viewer = await first(principalOf(sub));
    expect(viewer).toMatchObject({ id: sub, email, name: "Newcomer" });
    expect((await kit.auth.accounts.user.find(sub))?.email).toBe(email);
    // The second sight reads janus only.
    expect((await viewerOf(principalOf(sub)))?.id).toBe(sub);
  });

  test("a first sight takes the address and its proof from Clavix, never from the token", async () => {
    const sub = Bun.randomUUIDv7();
    const email = uniqueEmail("Proved");
    const viewer = await clavixViewerOf(kit.auth, () => ({
      user: async () =>
        remoteOf(sub, { email: email.toUpperCase(), emailVerified: true }),
    }))(principalOf(sub, { email: "x@evil.test", email_verified: true }));
    expect(viewer).toMatchObject({
      id: sub,
      email: email.toLowerCase(),
      emailVerified: true,
    });
  });

  test("an unverified account turns verified when Clavix says so, read at most once per delay", async () => {
    const user = await kit.auth.accounts.user.create({
      email: uniqueEmail("late"),
      name: "Late",
    });
    let reads = 0;
    const reader = () => ({
      user: async () => {
        reads += 1;
        return remoteOf(user.id, { email: user.email, emailVerified: false });
      },
    });
    const viewerOf = clavixViewerOf(kit.auth, reader);
    // A token claim proves nothing.
    const first = await viewerOf(
      principalOf(user.id, { email_verified: true }),
    );
    expect(first?.emailVerified).toBe(false);
    await viewerOf(principalOf(user.id));
    expect(reads).toBe(1);

    const other = await kit.auth.accounts.user.create({
      email: uniqueEmail("ok"),
      name: "Ok",
    });
    const verified = clavixViewerOf(kit.auth, () => ({
      user: async () =>
        remoteOf(other.id, { email: other.email, emailVerified: true }),
    }));
    expect((await verified(principalOf(other.id)))?.emailVerified).toBe(true);
    expect((await kit.auth.accounts.user.find(other.id))?.emailVerified).toBe(
      true,
    );
  });

  test("a Clavix address that differs from the janus one proves nothing", async () => {
    const user = await kit.auth.accounts.user.create({
      email: uniqueEmail("old"),
      name: "Old",
    });
    const viewer = await clavixViewerOf(kit.auth, () => ({
      user: async () =>
        remoteOf(user.id, { email: uniqueEmail("new"), emailVerified: true }),
    }))(principalOf(user.id));
    expect(viewer?.emailVerified).toBe(false);
  });

  test("a Clavix outage leaves the account unverified, not failed", async () => {
    const user = await kit.auth.accounts.user.create({
      email: uniqueEmail("out"),
      name: "Out",
    });
    const viewer = await clavixViewerOf(kit.auth, () => ({
      user: async () => {
        throw new Error("down");
      },
    }))(principalOf(user.id));
    expect(viewer).toMatchObject({ id: user.id, emailVerified: false });
  });

  test("an address held by another account is no viewer, not a failure", async () => {
    const held = await kit.auth.accounts.user.create({
      email: uniqueEmail("held"),
      name: "Held",
    });
    const sub = Bun.randomUUIDv7();
    const clash = clavixViewerOf(kit.auth, () => ({
      user: async () =>
        ({ id: sub, email: held.email, name: "Clash", active: true }) as never,
    }));
    expect(await clash(principalOf(sub))).toBeNull();
  });

  test("a sub Clavix does not know, or that is no UUIDv7, has no viewer", async () => {
    const unknown = clavixViewerOf(kit.auth, () => ({
      user: async () => null,
    }));
    expect(await unknown(principalOf(Bun.randomUUIDv7()))).toBeNull();
    expect(await unknown(principalOf("not-a-uuid"))).toBeNull();
  });
});

describe("what needs a janus session", () => {
  test("a Clavix viewer is refused 403, never step-up-required", async () => {
    const user = await kit.auth.accounts.user.create({
      email: uniqueEmail("js"),
      name: "Js",
    });
    const viewer = await clavixViewerOf(kit.auth, never)(principalOf(user.id));
    expect(() => requireJanusSession(viewer as never)).toThrow();
    try {
      requireJanusSession(viewer as never);
    } catch (error) {
      expect(
        (error as { extensions?: { code?: string } }).extensions?.code,
      ).toBe("auth.errors.forbidden");
    }
  });
});

describe("machine scope", () => {
  test("the machine client asks for the read-only users scope", () => {
    expect(CLAVIX_USERS_READ_SCOPE).toBe("clavix:users.read");
  });
});
