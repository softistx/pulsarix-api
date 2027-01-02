import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { actors } from "../../../core/shared/actors";
import { formDefinition, formLanguage } from "./definition.model";
import { humanSource } from "./form-translations.model";

export const formPreset = z.enum([
  "report",
  "idea",
  "question",
  "bug",
  "minimal",
]);
export type FormPreset = z.infer<typeof formPreset>;

// How a request sent with the form is treated: a ticket to work on, or a
// simple request answered without issues.
export const formProcessing = z.enum(["ticket", "request"]);
export type FormProcessing = z.infer<typeof formProcessing>;

// The organisation's form: the draft being edited, and the version published
// from it. `nameKey` is the name folded for case and accents, unique in the
// organisation.
export const forms = defineCollection({
  name: "forms",
  schema: z.object({
    _id: id(),
    name: z.string().trim().min(1).max(100),
    nameKey: z.string(),
    preset: formPreset.nullable().default(null),
    processing: formProcessing.default("ticket"),
    mainLanguage: formLanguage,
    // The languages the form is read in, the main one included.
    languages: z.array(formLanguage),
    draft: formDefinition,
    // The source each person's text of the draft was written against.
    humanSources: z.array(humanSource).default([]),
    publishedVersionId: objectId().nullable().default(null),
    publishedAt: z.date().nullable().default(null),
    // Set while a published form is offline: nothing offers it to the public.
    offlineAt: z.date().nullable().default(null),
    // First publication, or the last return online; null while offline.
    onlineSince: z.date().nullable().default(null),
    // Set when the form is archived: kept for its requests, offered nowhere.
    archivedAt: z.date().nullable().default(null),
  }),
  timestamps: true,
  optimisticLock: true,
  actors,
  indexes: [
    {
      key: { nameKey: 1 },
      unique: true,
      // The index is synced before the migration renames the forms that
      // shared a name across projects: those still have no `processing`.
      partialFilterExpression: { processing: { $exists: true } },
      name: "forms_nameKeyUnique",
    },
  ],
});
export type FormDocument = ReadDocumentOf<typeof forms>;
