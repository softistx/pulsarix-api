import { defineQueue } from "@softistx/redis";
import { z } from "zod";

// Every export of this file is a queue (src/config/queues.ts gathers them).

// One job per form whose texts wait for the translator: a later save replaces
// the waiting one (debounce), and a save during a run makes a new one. The job
// reads the form as it is when it runs, so running twice is harmless.
export const formTranslationJobs = defineQueue({
  name: "form-translations",
  schema: z.object({
    organisationId: z.string(),
    projectId: z.string(),
    formId: z.string(),
  }),
  attempts: 5,
  backoff: { base: "10s", max: "10m" },
  timeout: "5m",
  keepCompleted: false,
  keepFailed: "7d",
});
