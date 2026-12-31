import { defineRateLimit } from "@softistx/redis";

// Every export of this file is a rate limit (src/config/limits.ts gathers
// them).

// What one address may do with signing links, counted before anything else is
// read: the page, the file and a refusal alike.
export const signingIp = defineRateLimit({
  name: "documents.signing-ip",
  key: (params: { ip: string }) => params.ip,
  limit: 60,
  per: 10 * 60_000,
});

// What the server asks of that limit: `consume` is the bound limit of
// @softistx/redis.
export interface SigningLimits {
  signingIp: {
    consume(
      params: { ip: string },
      cost?: number,
      options?: { timeoutMs?: number },
    ): Promise<{ allowed: boolean; retryAfter: number }>;
  };
}
