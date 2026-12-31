import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { actors } from "../../../core/shared/actors";

export const fieldKind = z.enum([
  "text",
  "long_text",
  "date",
  "checkbox",
  "choice",
  "signature",
]);
export type FieldKind = z.infer<typeof fieldKind>;

// One field of a document. `page` counts from 0; `x`, `y`, `width` and
// `height` are fractions of the page as displayed (rotation applied, crop box
// respected), origin top left.
const documentField = z.object({
  id: z.string(),
  kind: fieldKind,
  label: z.string(),
  required: z.boolean(),
  options: z.array(z.string()).default([]),
  page: z.number().int().min(0),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});
export type DocumentField = z.infer<typeof documentField>;

// An organisation's PDF and its draft fields. `sourceKey` is the imported
// file in the organisation's private folder.
export const documentTemplates = defineCollection({
  name: "documentTemplates",
  schema: z.object({
    _id: id(),
    name: z.string().trim().min(1).max(120),
    sourceKey: z.string(),
    pageCount: z.number().int().min(1),
    fields: z.array(documentField).default([]),
    publishedVersionId: objectId().nullable().default(null),
    publishedAt: z.date().nullable().default(null),
    // Set when the template is archived: kept for what was sent from it.
    archivedAt: z.date().nullable().default(null),
  }),
  timestamps: true,
  optimisticLock: true,
  actors,
  indexes: [
    { key: { sourceKey: 1 }, name: "documentTemplates_sourceKey" },
    { key: { archivedAt: 1, name: 1 }, name: "documentTemplates_listing" },
  ],
});
export type DocumentTemplateDocument = ReadDocumentOf<typeof documentTemplates>;

// A published template, never written again: what a sending is made from.
export const documentTemplateVersions = defineCollection({
  name: "documentTemplateVersions",
  schema: z.object({
    _id: id(),
    templateId: objectId(),
    number: z.number().int().min(1),
    sourceKey: z.string(),
    sourceSha256: z.string(),
    pageCount: z.number().int().min(1),
    fields: z.array(documentField),
    // The source with its AcroForm fields, written by the server.
    fillableKey: z.string(),
    publishedAt: z.date(),
    publishedBy: z.string(),
  }),
  timestamps: true,
  actors,
  indexes: [
    {
      key: { templateId: 1, number: 1 },
      unique: true,
      name: "documentTemplateVersions_numberUnique",
    },
    {
      key: { sourceKey: 1 },
      name: "documentTemplateVersions_sourceKey",
    },
    {
      key: { fillableKey: 1 },
      name: "documentTemplateVersions_fillableKey",
    },
  ],
});
export type DocumentTemplateVersionDocument = ReadDocumentOf<
  typeof documentTemplateVersions
>;
