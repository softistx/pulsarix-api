import { localeSchema } from "@softistx/graphql-scalars";
import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import type { ObjectId } from "mongodb";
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

// A global field's question or help text in one language.
const localizedText = z.object({ language: localeSchema, label: z.string() });
export type FieldText = z.infer<typeof localizedText>;

// A field a project adds to its issues, or, with a null `projectId`, a field
// of the organisation that projects use (`customFieldUses`). Never deleted: an
// archived one keeps the values issues hold. `nameKey` is the name folded for
// case and accents (fields.rules.ts), unique in the project, or among the
// global fields.
export const customFields = defineCollection({
  name: "customFields",
  schema: z.object({
    _id: id(),
    projectId: objectId().nullable(),
    name: z.string().trim().min(1).max(100),
    nameKey: z.string(),
    kind: fieldKind,
    options: z.array(fieldOption).default([]),
    // The issue types it applies to; empty is every type. A global field's are
    // on each use.
    types: z.array(templateType).default([]),
    order: z.number().int().min(0),
    archivedAt: z.date().nullable().default(null),
    // Global fields only; left out rather than defaulted, so that the fields
    // stored before stay valid.
    labels: z.array(localizedText).optional(),
    helps: z.array(localizedText).optional(),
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

// A project's use of a global field: the issue types it applies to there, and
// its place among the project's fields.
export const customFieldUses = defineCollection({
  name: "customFieldUses",
  schema: z.object({
    _id: id(),
    projectId: objectId(),
    fieldId: objectId(),
    types: z.array(templateType),
    order: z.number().int().min(0),
  }),
  timestamps: true,
  actors,
  indexes: [
    {
      key: { projectId: 1, fieldId: 1 },
      unique: true,
      name: "customFieldUses_projectIdFieldIdUnique",
    },
    { key: { fieldId: 1 }, name: "customFieldUses_fieldId" },
  ],
});
export type CustomFieldUseDocument = ReadDocumentOf<typeof customFieldUses>;

// One document the writes on global fields and their uses all change, so that
// two transactions that check the same limit or name conflict and one retries.
export const fieldLocks = defineCollection({
  name: "fieldLocks",
  schema: z.object({ _id: z.literal("fields"), token: z.string() }),
});

// A field as one project sees it: its own, or a global one it uses, with the
// project's id, types and order.
export type ProjectField = Omit<CustomFieldDocument, "projectId"> & {
  projectId: ObjectId;
  global: boolean;
};
