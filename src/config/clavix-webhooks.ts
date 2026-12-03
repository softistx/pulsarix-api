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
import { realtime } from "./redis";

// Clavix's user events, POST /webhooks/clavix (Standard Webhooks, signed).
// A disabled or enabled Clavix user deactivates or reactivates the local
// janus account. A deleted one only deactivates it: erasing data waits for the
// owner's decision, never an event.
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
) {
  const users = auth.accounts.user;
  const client = realtime.client;
  const deactivate = async ({ user }: { user: { id: string } }) => {
    await users.setActive(user.id, false);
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
      },
      onLog: (event) => console.warn("clavix webhook", event),
    }),
  );
}
