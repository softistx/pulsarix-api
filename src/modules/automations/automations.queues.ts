import { defineQueue } from "@softistx/redis";
import { z } from "zod";

// Every export of this file is a queue (src/config/queues.ts gathers them).

// One job per activity of an issue that some enabled rule may react to. A
// retry resumes each rule's run after its last recorded step.
export const automationRuns = defineQueue({
  name: "automation-runs",
  schema: z.object({
    organisationId: z.string(),
    projectId: z.string(),
    issueId: z.string(),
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
  attempts: 5,
  backoff: { base: "10s", max: "10m" },
  timeout: "1m",
  keepCompleted: false,
  keepFailed: "7d",
});
