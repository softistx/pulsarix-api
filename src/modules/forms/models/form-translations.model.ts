import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { formLanguage } from "./definition.model";

// Which text of a definition, in which language, and the hash of the source it
// was written from.
export const humanSource = z.object({
  path: z.string(),
  language: formLanguage,
  sourceHash: z.string(),
});
export type HumanSource = z.infer<typeof humanSource>;

const automaticText = humanSource.extend({
  // Null on an entry that holds only a proposal or a failure.
  text: z.string().nullable().default(null),
  reviewed: z.boolean().default(false),
  // Offered beside a person's text, which is never overwritten.
  proposal: z
    .object({ text: z.string(), sourceHash: z.string() })
    .nullable()
    .default(null),
  // The source a translator agreed a person's text was right for. It is kept
  // here, not on the form, whose `version` a job never moves.
  confirmed: z.string().nullable().default(null),
  failure: z
    .object({ reason: z.string(), sourceHash: z.string() })
    .nullable()
    .default(null),
});
export type AutomaticText = z.infer<typeof automaticText>;

// A form's automatic texts, apart from the draft so that writing them never
// changes its `version`.
export const formTranslations = defineCollection({
  name: "formTranslations",
  schema: z.object({
    _id: id(),
    formId: objectId(),
    entries: z.array(automaticText).default([]),
  }),
  timestamps: true,
  indexes: [
    { key: { formId: 1 }, unique: true, name: "formTranslations_formIdUnique" },
  ],
});
export type FormTranslationsDocument = ReadDocumentOf<typeof formTranslations>;
