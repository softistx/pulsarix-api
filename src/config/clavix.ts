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

// An address counts as proved only when janus proved it or the token says
// `email_verified: true`: an absent claim is not a proof, since the
// invitation acceptance grants a role on the strength of the address.
export function emailVerifiedOf(
  principal: Pick<ClavixPrincipal, "claims">,
  janusVerified: boolean,
) {
  return janusVerified || principal.claims["email_verified"] === true;
}

// A janus user id is a lowercase UUIDv7: the only `sub` the local account
// can take as its id.
const UUID_V7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type MachineReader = Pick<ClavixMachine, "user">;

// The machine client that reads a Clavix account (`clavix:users.read` only,
// least privilege: the library's default scope is `clavix:users`), built on
// first use so an app without the machine variables boots.
let machine: MachineReader | undefined;
function serverMachine(): MachineReader {
  machine ??= clavixMachine.fromEnv(clavixEnv({ resource: true }), {
    scope: CLAVIX_USERS_READ_SCOPE,
  });
  return machine;
}

// The janus account of a `sub`. A sign-up at Clavix has none: it is made now,
// from the Clavix account, with the `sub` as its id (janus's `create` with a
// chosen UUIDv7). Null when Clavix does not know the `sub` or it is not a
// UUIDv7. A concurrent first request that lost the race reads the winner's.
async function accountOf(
  auth: Pick<Auth, "accounts">,
  sub: string,
  reader: MachineReader,
) {
  const users = auth.accounts.user;
  const existing = await users.find(sub);
  if (existing) return existing;
  if (!UUID_V7.test(sub)) return null;
  const remote = await reader.user({ id: sub });
  if (!remote?.active) return null;
  try {
    return await users.create(
      {
        email: remote.email,
        name: remote.name?.trim() || remote.email,
      },
      { id: sub },
    );
  } catch (error) {
    const raced = await users.find(sub);
    if (raced) return raced;
    // The address belongs to another account: no viewer, not a failure.
    if (error instanceof JanusError) return null;
    throw error;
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
    const user = await accountOf(auth, principal.subject, {
      user: (query) => reader().user(query),
    });
    if (!user || user.active === false) return null;
    const proved = secondFactorOf(principal);
    return {
      ...viewerOf(user),
      emailVerified: emailVerifiedOf(principal, user.emailVerified),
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
