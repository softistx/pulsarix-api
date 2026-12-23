import { defineCollection, id, type ReadDocumentOf } from "@softistx/mongo";
import { z } from "zod";
import { actors } from "../../core/shared/actors";

// A translation of a term into one language: a list per language, never a field
// per language (the languages are data).
const termTranslation = z.object({
  language: z.string(),
  label: z.string().trim().min(1).max(100),
});

// A term of the organisation's translation glossary: how it reads in other
// languages, or that it stays as it is (`keepAsIs`, then no translations).
// `termKey` is the term folded for case, accents and spaces
// (glossary.rules.ts), unique per source language in the organisation.
export const glossaryTerms = defineCollection({
  name: "glossaryTerms",
  schema: z.object({
    _id: id(),
    term: z.string().trim().min(1).max(100),
    termKey: z.string(),
    sourceLanguage: z.string(),
    keepAsIs: z.boolean(),
    translations: z.array(termTranslation).default([]),
  }),
  timestamps: true,
  optimisticLock: true,
  actors,
  indexes: [
    {
      key: { sourceLanguage: 1, termKey: 1 },
      unique: true,
      name: "glossaryTerms_sourceTermUnique",
    },
  ],
});
export type GlossaryTermDocument = ReadDocumentOf<typeof glossaryTerms>;

// The lock every write of the glossary raises, so that the limit holds between
// writers (src/core/shared/lock-documents.ts).
export const glossaryLocks = defineCollection({
  name: "glossaryLocks",
  schema: z.object({
    _id: z.string(),
    version: z.number().int().default(0),
  }),
});
