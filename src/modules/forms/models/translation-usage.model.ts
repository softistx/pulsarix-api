import { defineCollection, type ReadDocumentOf } from "@softistx/mongo";
import { z } from "zod";

// What the organisation spent on translation in one month, `_id` being the
// month (`2026-12`). One document per month, in the organisation's database.
export const translationUsage = defineCollection({
  name: "translationUsage",
  schema: z.object({
    _id: z.string(),
    // Billed, plus what calls in flight have reserved.
    tokens: z.number().default(0),
    reserved: z.number().default(0),
    // The cap a call no longer fitted under: nothing more is sent this month
    // unless the operator raises it.
    stoppedAt: z.number().nullable().default(null),
  }),
});
export type TranslationUsageDocument = ReadDocumentOf<typeof translationUsage>;
