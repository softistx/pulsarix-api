import { localeSchema } from "@softistx/graphql-scalars";
import { z } from "zod";
import { fieldKind } from "../../fields/public";

// The content of a form, as the draft and every version hold it. A text is a
// list per language: a language left out is simply absent.

export const formLanguage = localeSchema;
export type FormLanguage = z.infer<typeof formLanguage>;

export const requestType = z.enum(["bug", "question", "suggestion"]);
export type RequestType = z.infer<typeof requestType>;

export const formSource = z.enum([
  "title",
  "description",
  "type",
  "impact",
  "email",
  "attachments",
  "custom",
]);
export type FormSource = z.infer<typeof formSource>;

// The share of its row a single-line question asks for. The wide kinds always
// take the whole row, whatever is stored here.
export const fieldWidth = z.enum([
  "auto",
  "third",
  "half",
  "twoThirds",
  "full",
]);
export type FieldWidth = z.infer<typeof fieldWidth>;

const localized = z.object({ language: formLanguage, label: z.string() });
export type LocalizedText = z.infer<typeof localized>;
const texts = z.array(localized).default([]);

const choice = z.object({ id: z.string(), labels: texts });
export type FormChoice = z.infer<typeof choice>;

const option = z.object({
  id: z.string(),
  label: z.string(),
  colour: z.string(),
});
export type FormOption = z.infer<typeof option>;

export const formField = z.object({
  id: z.string(),
  source: formSource,
  // A `custom` question's own answer kind and, for a choice, its options.
  kind: fieldKind.nullable().default(null),
  options: z.array(option).default([]),
  labels: texts,
  helps: texts,
  required: z.boolean().default(false),
  hidden: z.boolean().default(false),
  multiline: z.boolean().default(false),
  width: fieldWidth.default("auto"),
  // The request types it is shown for; empty is every type.
  types: z.array(requestType).default([]),
  // The key the host page prefills it by.
  hostKey: z.string().nullable().default(null),
  // The kept choices of `type` and `impact`; empty is all of them.
  choices: z.array(choice).default([]),
  // The translated labels of a custom question's options.
  optionLabels: z.array(choice).default([]),
});
export type FormField = z.infer<typeof formField>;

export const formGroup = z.object({
  id: z.string(),
  title: texts,
  help: texts,
  types: z.array(requestType).default([]),
  fields: z.array(formField).default([]),
});
export type FormGroup = z.infer<typeof formGroup>;

export const formDefinition = z.object({
  title: texts,
  intro: texts,
  thanks: texts,
  groups: z.array(formGroup).default([]),
});
export type FormDefinition = z.infer<typeof formDefinition>;
