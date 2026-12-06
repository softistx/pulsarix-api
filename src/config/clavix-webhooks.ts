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
import { profileOfUser } from "../core/auth/profile";
import { type MachineReader, serverMachine, syncProfile } from "./clavix";
import { realtime } from "./redis";

// Clavix's user events, POST /webhooks/clavix (Standard Webhooks, signed).
// A disabled or enabled Clavix user deactivates or reactivates the local
// janus account. A deleted one only deactivates it: erasing data waits for the
// owner's decision, never an event.
//
// The profile events (`user.profileUpdated`, `user.avatarChanged`,
// `user.avatarRemoved`) carry the user's identifiers only: the handler reads
// the user again through the machine client and stores the names, the language
// and the picture's address on the account. A removed avatar clears the
// picture whatever the read says. A user Clavix no longer knows is left to
// `user.deleted`.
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
  reader: () => MachineReader = serverMachine,
) {
  const users = auth.accounts.user;
  const client = realtime.client;
  const deactivate = async ({ user }: { user: { id: string } }) => {
    await users.setActive(user.id, false);
  };
  // At-least-once and idempotent: a repeat writes the same values.
  const refresh =
    (cleared: boolean) =>
    async ({
      user,
      event,
    }: {
      user: { id: string };
      event: { sub: string };
    }) => {
      const remote = await reader().user({ id: event.sub });
      const current = remote && (await users.find(user.id));
      if (!remote || !current) return;
      const name = remote.name?.trim();
      await syncProfile(
        users,
        current,
        {
          ...profileOfUser(remote),
          ...(name && { name }),
          ...(cleared && { picture: null }),
        },
        { language: true },
      );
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
        "user.profileUpdated": refresh(false),
        "user.avatarChanged": refresh(false),
        "user.avatarRemoved": refresh(true),
      },
      onLog: (event) => console.warn("clavix webhook", event),
    }),
  );
}
