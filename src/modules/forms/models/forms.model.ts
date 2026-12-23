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

// A project's form: the draft being edited, and the version published from it.
// `nameKey` is the name folded for case and accents, unique in the project.
export const forms = defineCollection({
  name: "forms",
  schema: z.object({
    _id: id(),
    projectId: objectId(),
    name: z.string().trim().min(1).max(100),
    nameKey: z.string(),
    preset: formPreset.nullable().default(null),
    mainLanguage: formLanguage,
    // The languages the form is read in, the main one included.
    languages: z.array(formLanguage),
    draft: formDefinition,
    // The source each person's text of the draft was written against.
    humanSources: z.array(humanSource).default([]),
    publishedVersionId: objectId().nullable().default(null),
    publishedAt: z.date().nullable().default(null),
  }),
  timestamps: true,
  optimisticLock: true,
  actors,
  indexes: [
    {
      key: { projectId: 1, nameKey: 1 },
      unique: true,
      name: "forms_projectIdNameKeyUnique",
    },
  ],
});
export type FormDocument = ReadDocumentOf<typeof forms>;
