import {
  type ClavixPrincipal,
  clavixResource,
  memoryDpopReplayStore,
} from "@softistx/alxia-clavix";
import { clavixEnv } from "@softistx/alxia-clavix/env";
import {
  CLAVIX_USERS_READ_SCOPE,
  type ClavixMachine,
  clavixMachine,
} from "@softistx/alxia-clavix/machine";
import { redisDpopReplayStore } from "@softistx/alxia-redis";
import { JanusError } from "@softistx/janus";
import type { Auth } from "../core/auth";
import { followAddress, type LocalAccount } from "../core/auth/follow-address";
import { type LiveProfiles, liveProfiles } from "../core/auth/live-profile";
import { recheckGate } from "../core/auth/recheck";
import { type Viewer, viewerOf } from "../core/auth/viewer";
import { realtime } from "./redis";

// The Clavix resource server: /graphql and /media read their viewer from a
// Clavix access token (DPoP-bound, sent by pulsarix-ui's BFF). A bad
// environment stops the boot, naming every variable (never a value).
// `sub` is the janus user id (kept by the import, or chosen at the account's
// first sight below): the app's own account is read from it, and a
// deactivated account is refused (401 `inactive`).

// The routes that read a Clavix token: /graphql, and /media and its files.
// Never /public/* (the widget's anonymous surface) nor /webhooks/*.
export const clavixRoutes = (request: Request) => {
  const { pathname } = new URL(request.url);
  return (
    pathname === "/graphql" ||
    pathname === "/media" ||
    pathname.startsWith("/media/")
  );
};

// When the user last authenticated at Clavix: the token's `auth_time`
// (seconds). It stands for the janus session's `authenticatedAt` that the
// step-up checks read (`requireFresh`, 10 minutes). Without it the viewer is
// never fresh.
export function authenticatedAtOf(principal: Pick<ClavixPrincipal, "claims">) {
  const { auth_time: authTime } = principal.claims;
  return typeof authTime === "number" ? new Date(authTime * 1000) : null;
}

// The `amr` values (RFC 8176) that show a second factor was proved at Clavix.
const SECOND_FACTOR_AMR = ["mfa", "otp", "hwk", "swk", "passkey"];

// Whether the token's `amr` shows a second factor. Only this counts: the
// janus TOTP secrets are not carried to Clavix, so the janus flag proves
// nothing there.
export function secondFactorOf(principal: Pick<ClavixPrincipal, "claims">) {
  const { amr } = principal.claims;
  return (
    Array.isArray(amr) &&
    amr.some((value) => SECOND_FACTOR_AMR.includes(String(value)))
  );
}

// A janus user id is a lowercase UUIDv7: the only `sub` the local account
// can take as its id.
const UUID_V7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export type MachineReader = Pick<ClavixMachine, "user">;

// The machine client that reads a Clavix account (`clavix:users.read` only,
// least privilege: the library's default scope is `clavix:users`), built on
// first use so an app without the machine variables boots.
let machine: MachineReader | undefined;
export function serverMachine(): MachineReader {
  machine ??= clavixMachine.fromEnv(clavixEnv({ resource: true }), {
    scope: CLAVIX_USERS_READ_SCOPE,
  });
  return machine;
}

// The live profile reads of the server (the machine client, at most 5 minutes
// per `sub`): the app keeps no copy of the user's name or picture.
let profiles: LiveProfiles | undefined;
export function serverProfiles(): LiveProfiles {
  profiles ??= liveProfiles(() => (query) => serverMachine().user(query));
  return profiles;
}

// Clavix access tokens carry no e-mail claim, so an address is proved by the
// janus record or by the Clavix account (`emailVerified` of the machine read).
// An unverified local account re-reads Clavix at most once per this delay.
const rechecks = recheckGate({ delayMs: 60_000 });

// The janus account of a `sub`. A sign-up at Clavix has none: it is made now,
// from the Clavix account (its address, case-folded, and its verification),
// with the `sub` as its id (janus's `create` with a chosen UUIDv7). Null when
// Clavix does not know the `sub` or it is not a UUIDv7. A concurrent first
// request that lost the race reads the winner's.
async function accountOf(
  auth: Pick<Auth, "accounts">,
  sub: string,
  reader: MachineReader,
) {
  const users = auth.accounts.user;
  const existing = await users.find(sub);
  if (existing) return provedOf(users, existing, reader);
  if (!UUID_V7.test(sub)) return null;
  const remote = await reader.user({ id: sub });
  if (!remote?.active) return null;
  const email = remote.email.trim().toLowerCase();
  try {
    const created = await users.create(
      { email, name: remote.name?.trim() || email },
      { id: sub },
    );
    return remote.emailVerified
      ? await users.setEmailVerified(created, true)
      : created;
  } catch (error) {
    const raced = await users.find(sub);
    if (raced) return raced;
    // The address belongs to another account: no viewer (401), logged by sub
    // only. Any other failure (a store outage included) stays a failure.
    if (error instanceof JanusError && error.code === "LOGIN_TAKEN") {
      console.warn("clavix first sight: address already held", { sub });
      return null;
    }
    throw error;
  }
}

// An unverified account is read at Clavix again (at most once per minute per
// account): when Clavix says verified, the flag turns on for the address janus
// holds, and a different address (changed at Clavix, its event missed) is
// followed. A verified account reads nothing here: `user.emailChanged` moves it
// (src/config/clavix-webhooks.ts). A Clavix outage leaves it unverified.
async function provedOf(
  users: Auth["accounts"]["user"],
  user: LocalAccount,
  reader: MachineReader,
) {
  if (user.emailVerified || !rechecks.due(user.id)) return user;
  try {
    const remote = await reader.user({ id: user.id });
    const same =
      remote?.emailVerified === true &&
      remote.email.trim().toLowerCase() === user.email.toLowerCase();
    return same
      ? await users.setEmailVerified(user, true)
      : await followAddress(users, user, remote);
  } catch (error) {
    console.error("clavix e-mail proof unavailable", error);
    return user;
  }
}

// The principal's account as the API's viewer: the janus account read now (or
// made on first sight), no janus session (`sessionId` and `sessionExpiresAt`
// stay null), and the sign-in time of the token as `authenticatedAt`. Null for
// a deactivated account (401 `inactive`).
export function clavixViewerOf(
  auth: Pick<Auth, "accounts">,
  reader: () => MachineReader = serverMachine,
) {
  return async (principal: ClavixPrincipal): Promise<Viewer | null> => {
    const found = await accountOf(auth, principal.subject, {
      user: (query) => reader().user(query),
    });
    if (!found || found.active === false) return null;
    const user = found;
    const proved = secondFactorOf(principal);
    return {
      ...viewerOf(user),
      emailVerified: user.emailVerified,
      hasSecondFactor: proved,
      secondFactorToRenew: user.hasSecondFactor && !proved,
      authenticatedAt: authenticatedAtOf(principal),
    };
  };
}

export function clavixViewer(
  auth: Pick<Auth, "accounts">,
  reader?: () => MachineReader,
) {
  const settings = clavixEnv({ resource: true });
  return clavixResource<Viewer>({
    issuer: settings.issuer,
    audience: settings.audience,
    origin: settings.origin,
    scope: settings.scope,
    // Shared by every instance; the in-process store only without Redis (development).
    replay: realtime.client
      ? redisDpopReplayStore(realtime.client, { name: "pulsarix:dpop" })
      : memoryDpopReplayStore(),
    carries: clavixRoutes,
    viewerOf: clavixViewerOf(auth, reader),
    onError: (error) => console.error("clavix viewer failed", error),
  });
}
