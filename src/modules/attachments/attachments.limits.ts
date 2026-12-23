import { defineRateLimit } from "@softistx/redis";

// The rate limit of `PUT /media/attachments` (src/config/limits.ts gathers the
// limits, src/config/redis.ts wires them under the `pulsarix` prefix). The
// window is in milliseconds.

// Uploads by one account: ten full batches (`maxPerOwner`) in ten minutes.
export const attachmentUpload = defineRateLimit({
  name: "attachments.upload-account",
  key: (p: { accountId: string }) => p.accountId,
  limit: 200,
  per: 10 * 60_000,
});

// What the guard asks of that limit; absent without Redis.
export interface UploadLimits {
  attachmentUpload: {
    consume(
      params: { accountId: string },
      cost?: number,
      options?: { timeoutMs?: number },
    ): Promise<{ allowed: boolean; retryAfter: number }>;
  };
}
