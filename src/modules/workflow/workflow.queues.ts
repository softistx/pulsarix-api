import { defineQueue } from "@softistx/redis";
import { z } from "zod";

// Every export of this file is a queue (src/config/queues.ts gathers them).

// One job per move whose transition has effects. A retry resumes its run after
// the last recorded step.
export const workflowRuns = defineQueue({
  name: "workflow-runs",
  schema: z.object({ organisationId: z.string(), runId: z.string() }),
  attempts: 5,
  backoff: { base: "10s", max: "10m" },
  timeout: "1m",
  keepCompleted: false,
  keepFailed: "7d",
});

// Every five minutes, the runs whose job was lost are enqueued again.
export const workflowSweep = defineQueue({
  name: "workflow-sweep",
  schema: z.object({}),
  attempts: 3,
  backoff: { base: "30s", max: "2m" },
  timeout: "4m",
  keepCompleted: false,
  keepFailed: "7d",
  schedules: {
    frequent: { cron: "*/5 * * * *", timezone: "UTC", data: {} },
  },
});
