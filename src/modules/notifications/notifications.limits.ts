import { defineRateLimit } from "@softistx/redis";

// The rate limit of `subscribePush` (src/config/limits.ts gathers the limits).
// The window is in milliseconds.

// Devices recorded by one account.
export const pushSubscribeAccount = defineRateLimit({
  name: "notifications.push-subscribe",
  key: (p: { accountId: string }) => p.accountId,
  limit: 20,
  per: 10 * 60_000,
});

// What the resolver asks of that limit; absent without Redis.
export interface PushLimits {
  pushSubscribeAccount: {
    consume(
      params: { accountId: string },
      cost?: number,
      options?: { timeoutMs?: number },
    ): Promise<{ allowed: boolean; retryAfter: number }>;
  };
}
