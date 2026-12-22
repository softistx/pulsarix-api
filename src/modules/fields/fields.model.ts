import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { actors } from "../../core/shared/actors";
import { colour, templateType } from "../projects/public";

// What a field holds (plan §20.8). It never changes: the values stored on the
// issues are of this kind.
export const fieldKind = z.enum([
  "text",
  "number",
  "date",
  "singleChoice",
  "multiChoice",
  "person",
]);
export type FieldKind = z.infer<typeof fieldKind>;

// A choice of a choice field: issues refer to it by its id.
const fieldOption = z.object({
  id: objectId(),
  label: z.string().trim().min(1).max(100),
  colour,
});
export type FieldOption = z.infer<typeof fieldOption>;

// A field a project adds to its issues. Never deleted: an archived one keeps
// the values issues hold. `nameKey` is the name folded for case and accents
// (fields.rules.ts), unique in the project.
export const customFields = defineCollection({
  name: "customFields",
  schema: z.object({
    _id: id(),
    projectId: objectId(),
    name: z.string().trim().min(1).max(100),
    nameKey: z.string(),
    kind: fieldKind,
    options: z.array(fieldOption).default([]),
    // The issue types it applies to; empty is every type.
    types: z.array(templateType).default([]),
    order: z.number().int().min(0),
    archivedAt: z.date().nullable().default(null),
  }),
  timestamps: true,
  optimisticLock: true,
  actors,
  indexes: [
    {
      key: { projectId: 1, nameKey: 1 },
      unique: true,
      name: "customFields_projectIdNameKeyUnique",
    },
    { key: { projectId: 1, order: 1 }, name: "customFields_projectIdOrder" },
  ],
});
export type CustomFieldDocument = ReadDocumentOf<typeof customFields>;
