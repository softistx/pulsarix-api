import { clavixEnv } from "@softistx/alxia-clavix/env";
import {
  clavixWebhookRoute,
  clavixWebhooks,
  memoryDedupeStore,
  memoryStatusOrderStore,
} from "@softistx/alxia-clavix/webhooks";
import {
  redisWebhookDedupeStore,
  redisWebhookStatusOrderStore,
} from "@softistx/alxia-redis";
import type { Auth } from "../core/auth";
import { followAddress } from "../core/auth/follow-address";
import type { LiveProfiles } from "../core/auth/live-profile";
import type { MachineReader } from "./clavix";
import { realtime } from "./redis";

// Clavix's user events, POST /webhooks/clavix (Standard Webhooks, signed).
// A disabled or enabled Clavix user deactivates or reactivates the local
// janus account. A deleted one only deactivates it: erasing data waits for the
// owner's decision, never an event.
//
// The profile events (`user.profileUpdated`, `user.avatarChanged`,
// `user.avatarRemoved`) carry the user's identifiers only, and the app keeps no
// copy of the profile: each one just drops the cached live read
// (`forgetProfile`), so the next request reads Clavix again. Nothing is written.
//
// `user.emailChanged` carries no address: the account is read with the machine
// client, uncached, and takes the address once Clavix says it is verified
// (src/core/auth/follow-address.ts). A failed read or write throws, so the
// delivery answers 500 and Clavix sends it again.
//
// The route exists only once CLAVIX_WEBHOOK_SECRET_FILE is set; without it the
// path is unrouted (404) and nothing else changes.
export interface WebhookSecret {
  secret?: string | undefined;
  secretFile?: string | undefined;
}

// The server's: CLAVIX_WEBHOOK_SECRET_FILE.
export const serverWebhookSecret = (): WebhookSecret => ({
  secretFile: clavixEnv().webhookSecretFile,
});

export function clavixWebhookPlugin(
  auth: Pick<Auth, "accounts">,
  { secret, secretFile }: WebhookSecret,
  profiles: Pick<LiveProfiles, "forgetProfile">,
  machine: () => MachineReader,
) {
  const users = auth.accounts.user;
  const client = realtime.client;
  const deactivate = async ({ user }: { user: { id: string } }) => {
    await users.setActive(user.id, false);
  };
  // At-least-once and idempotent: forgetting twice is forgetting once.
  const forget = async ({ event }: { event: { sub: string } }) => {
    profiles.forgetProfile(event.sub);
  };
  return clavixWebhookRoute(
    clavixWebhooks({
      ...(secret && { secret }),
      ...(secretFile && { secretFile }),
      dedupe: client
        ? redisWebhookDedupeStore(client, { name: "pulsarix:clavix-webhooks" })
        : memoryDedupeStore(),
      order: client
        ? redisWebhookStatusOrderStore(client, {
            name: "pulsarix:clavix-status",
          })
        : memoryStatusOrderStore(),
      resolve: async (sub) => (await users.find(sub)) ?? null,
      on: {
        "user.disabled": deactivate,
        "user.enabled": async ({ user }) => {
          await users.setActive(user.id, true);
        },
        "user.deleted": deactivate,
        "user.emailChanged": async ({ user, event }) => {
          profiles.forgetProfile(event.sub);
          const remote = await machine().user({ id: event.sub });
          await followAddress(users, user, remote);
        },
        "user.profileUpdated": forget,
        "user.avatarChanged": forget,
        "user.avatarRemoved": forget,
      },
      onLog: (event) => console.warn("clavix webhook", event),
    }),
  );
}
