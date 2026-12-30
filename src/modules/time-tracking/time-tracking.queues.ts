import { defineQueue } from "@softistx/redis";
import { z } from "zod";

// The sweep that tells the owner of a timer that has run long.
export const timerReminders = defineQueue({
  name: "time-timer-reminders",
  schema: z.object({}),
  attempts: 3,
  backoff: { base: "1m", max: "5m" },
  timeout: "5m",
  keepCompleted: false,
  keepFailed: "7d",
  schedules: {
    frequent: { cron: "*/5 * * * *", timezone: "UTC", data: {} },
  },
});
