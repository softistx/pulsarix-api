import { localeSchema } from "@softistx/graphql-scalars";
import { defineCollection, type ReadDocumentOf } from "@softistx/mongo";
import { z } from "zod";

// The languages the product ships, in the core database: data, so that one is
// added without a release (the migration seeds English and French). `_id` is
// the BCP 47 tag, `labels` its name per language, `order` where it is listed.
// Never deleted, only retired (`retiredAt`): records keep naming it.
export const languages = defineCollection({
  name: "languages",
  schema: z.object({
    _id: localeSchema,
    labels: z.record(z.string(), z.string().min(1).max(200)),
    order: z.number().int().min(0),
    retiredAt: z.date().nullable().default(null),
  }),
});

export type LanguageDocument = ReadDocumentOf<typeof languages>;
