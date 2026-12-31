import { defineQueue } from "@softistx/redis";
import { z } from "zod";

// Every export of this file is a queue (src/config/queues.ts gathers them).

// A signer's e-mail: the invitation or a reminder. A mail that fails is
// retried with a growing wait; a job that completes leaves nothing behind.
export const documentSignerMail = defineQueue({
  name: "document-signer-mail",
  schema: z.object({
    organisationId: z.string(),
    sendingId: z.string(),
    mail: z.number(),
  }),
  attempts: 5,
  backoff: { base: "30s", max: "30m" },
  timeout: "1m",
  keepCompleted: false,
  keepFailed: "7d",
});

// The signed file mailed to one of its two recipients.
export const documentSignedCopy = defineQueue({
  name: "document-signed-copy",
  schema: z.object({
    organisationId: z.string(),
    sendingId: z.string(),
    to: z.enum(["signer", "sender"]),
  }),
  attempts: 5,
  backoff: { base: "30s", max: "30m" },
  timeout: "2m",
  keepCompleted: false,
  keepFailed: "7d",
});

// Expires the sendings past their 30 days and sends the one reminder. Every
// run does what is due and nothing else, so it is safe to repeat.
export const documentSendingSweep = defineQueue({
  name: "document-sending-sweep",
  schema: z.object({}),
  attempts: 3,
  backoff: { base: "1m", max: "15m" },
  timeout: "10m",
  keepCompleted: false,
  keepFailed: "7d",
  schedules: {
    frequent: { cron: "*/5 * * * *", timezone: "UTC", data: {} },
  },
});
