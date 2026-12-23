import { defineCollection, type ReadDocumentOf } from "@softistx/mongo";
import { z } from "zod";
import { TEXT_SCOPES } from "../../i18n/overrides";

// The texts laid over the ones shipped in code: overrides and further
// languages, never a copy of the code's. One document per (scope, key), `_id`
// is `<scope>:<key>`; `texts` is a map by BCP 47 tag, so that a language is one
// text by construction and is written alone (`$set texts.<tag>`). `updatedAt`
// tells the server to read again: every write sets it.
export const translations = defineCollection({
  name: "translations",
  schema: z.object({
    _id: z.string(),
    scope: z.enum(TEXT_SCOPES),
    key: z.string().min(1).max(200),
    texts: z.record(z.string(), z.string().min(1).max(10_000)),
    updatedAt: z.date(),
  }),
  indexes: [{ key: { updatedAt: -1 } }],
});

export type TranslationDocument = ReadDocumentOf<typeof translations>;
