import { describe, expect, test } from "bun:test";
import type { ClavixPrincipal } from "@softistx/alxia-clavix";
import { CLAVIX_USERS_READ_SCOPE } from "@softistx/alxia-clavix/machine";
import { authApp, uniqueEmail } from "~/auth";
import { requireJanusSession } from "../core/access/guards";
import {
  authenticatedAtOf,
  clavixRoutes,
  clavixViewerOf,
  emailVerifiedOf,
  secondFactorOf,
} from "./clavix";

const principalOf = (
  subject: string,
  claims: Record<string, unknown> = {},
): ClavixPrincipal =>
  ({ issuer: "https://clavix.test", subject, scopes: [], claims }) as never;

const kit = authApp();
const never = () => ({
  user: async () => {
    throw new Error("the machine is not read for a known account");
  },
});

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

  test("an e-mail is proved by janus or by email_verified true, never by silence", () => {
    expect(emailVerifiedOf(principalOf("s"), false)).toBe(false);
    expect(
      emailVerifiedOf(principalOf("s", { email_verified: false }), false),
    ).toBe(false);
    expect(
      emailVerifiedOf(principalOf("s", { email_verified: true }), false),
    ).toBe(true);
    expect(emailVerifiedOf(principalOf("s"), true)).toBe(true);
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
