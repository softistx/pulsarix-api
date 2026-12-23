import { defineNotifyQueues } from "@softistx/notify/redis";
import { defineQueue } from "@softistx/redis";
import { z } from "zod";

// Every export of this file is a queue (src/config/redis.ts wires them all).

// The queues of @softistx/notify: one job per notice to deliver, per push and
// per mail (notifications.worker.ts starts their workers).
export const {
  deliver: notifyDeliver,
  push: notifyPush,
  mail: notifyMail,
} = defineNotifyQueues();

// Hands over to the notice centre the rows a crash left behind.
export const notificationHandOverSweep = defineQueue({
  name: "notification-hand-over-sweep",
  schema: z.object({}),
  attempts: 3,
  backoff: { base: "30s", max: "5m" },
  timeout: "5m",
  keepCompleted: false,
  keepFailed: "7d",
  schedules: {
    frequent: { cron: "*/5 * * * *", timezone: "UTC", data: {} },
  },
});
