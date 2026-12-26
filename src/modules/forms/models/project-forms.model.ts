import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { actors } from "../../../core/shared/actors";

// Where the form sits among the project's tabs; null is no tab of its own.
const formTab = z.object({
  name: z.string().trim().min(1).max(40),
  order: z.number().int().min(0),
});
export type FormTab = z.infer<typeof formTab>;

// A question's answer prefills a project field. For a choice, each of the
// question's options names the field's option it stands for.
const formMapping = z.object({
  questionId: z.string(),
  customFieldId: objectId(),
  options: z
    .array(z.object({ optionId: z.string(), fieldOptionId: objectId() }))
    .default([]),
});
export type FormMapping = z.infer<typeof formMapping>;
// A mapping as read: `broken` once it prefills nothing.
export type FormMappingView = FormMapping & { broken: boolean };

// A form linked to a project. Unlinking keeps the row, for the requests sent
// through it; linking again revives it.
export const projectForms = defineCollection({
  name: "projectForms",
  schema: z.object({
    _id: id(),
    projectId: objectId(),
    formId: objectId(),
    tab: formTab.nullable().default(null),
    mappings: z.array(formMapping).default([]),
    unlinkedAt: z.date().nullable().default(null),
  }),
  timestamps: true,
  actors,
  indexes: [
    {
      key: { projectId: 1, formId: 1 },
      unique: true,
      name: "projectForms_projectIdFormIdUnique",
    },
    { key: { formId: 1 }, name: "projectForms_formId" },
  ],
});
export type ProjectFormDocument = ReadDocumentOf<typeof projectForms>;
