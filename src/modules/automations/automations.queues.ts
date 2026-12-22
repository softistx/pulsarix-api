import { defineQueue } from "@softistx/redis";
import { z } from "zod";

// Every export of this file is a queue (src/config/queues.ts gathers them).

const target = {
  organisationId: z.string(),
  projectId: z.string(),
  issueId: z.string(),
};

// One job per occurrence of a trigger on one issue, when some enabled rule may
// react to it: an activity of the issue, its due date passing, or its sprint
// starting or closing. A retry resumes each rule's run after its last recorded
// step.
export const automationRuns = defineQueue({
  name: "automation-runs",
  schema: z.discriminatedUnion("source", [
    z.object({
      source: z.literal("activity"),
      ...target,
      activityId: z.string(),
      verb: z.enum(["created", "updated", "moved"]),
      changes: z.array(
        z.object({
          field: z.string(),
          from: z.string().nullable(),
          to: z.string().nullable(),
        }),
      ),
    }),
    // `dueDay`: the due date as a day of the organisation's time zone.
    z.object({
      source: z.literal("due"),
      ...target,
      dueDay: z.string(),
    }),
    z.object({
      source: z.literal("sprint"),
      ...target,
      sprintId: z.string(),
      event: z.enum(["started", "closed"]),
    }),
  ]),
  attempts: 5,
  backoff: { base: "10s", max: "10m" },
  timeout: "1m",
  keepCompleted: false,
  keepFailed: "7d",
});

// Every 15 minutes, finds in each organisation the issues whose due day has
// passed and enqueues their runs (automations.due.ts). Safe to repeat.
export const automationDueDates = defineQueue({
  name: "automation-due-dates",
  schema: z.object({}),
  attempts: 3,
  backoff: { base: "1m", max: "15m" },
  timeout: "10m",
  keepCompleted: false,
  keepFailed: "7d",
  schedules: {
    frequent: { cron: "*/15 * * * *", timezone: "UTC", data: {} },
  },
});
