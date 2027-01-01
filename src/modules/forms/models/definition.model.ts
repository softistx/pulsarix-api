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
  // The machine code conditions name it by, unique in its question.
  code: z.string().default(""),
  label: z.string(),
  colour: z.string(),
  // The ids it had before it took a global field's (rules/former-ids.rules.ts).
  formerIds: z.array(z.string()).optional(),
});
export type FormOption = z.infer<typeof option>;

export const conditionMatch = z.enum(["all", "any"]);
export const conditionOperator = z.enum([
  "in",
  "notIn",
  "greaterThan",
  "lessThan",
  "filled",
  "empty",
]);

// When a group or a question is shown: what questions above it were answered.
const formCondition = z.object({
  match: conditionMatch,
  rules: z
    .array(
      z.object({
        question: z.string(),
        operator: conditionOperator,
        values: z.array(z.string()).default([]),
      }),
    )
    .default([]),
});
export type FormCondition = z.infer<typeof formCondition>;

export const formField = z.object({
  id: z.string(),
  // The machine code conditions name it by, unique in the form.
  code: z.string().default(""),
  source: formSource,
  // The global field a `custom` question is linked to: its texts, kind and
  // options are then copies of the field's. Absent when not linked.
  customFieldId: z.string().nullish(),
  // A `custom` question's own answer kind and, for a choice, its options.
  kind: fieldKind.nullable().default(null),
  options: z.array(option).default([]),
  labels: texts,
  helps: texts,
  required: z.boolean().default(false),
  hidden: z.boolean().default(false),
  multiline: z.boolean().default(false),
  width: fieldWidth.default("auto"),
  // Its columns in its group's grid; null on a version older than the grid.
  span: z.number().int().nullable().default(null),
  // Starts a row, even where it would fit on the one before.
  newLine: z.boolean().default(false),
  // When it is shown; null is always. A limit by request type is one.
  condition: formCondition.nullable().default(null),
  // The key the host page prefills it by.
  hostKey: z.string().nullable().default(null),
  // The kept choices of `type` and `impact`; empty is all of them.
  choices: z.array(choice).default([]),
  // The translated labels of a custom question's options.
  optionLabels: z.array(choice).default([]),
});
export type FormField = z.infer<typeof formField>;

export const blockKind = z.enum(["text", "heading", "callout", "separator"]);
export const calloutTone = z.enum(["info", "warning", "important"]);

// What a group shows between its questions. It is answered by nobody.
export const formBlock = z.object({
  id: z.string(),
  kind: blockKind,
  // A callout's; null on the others.
  tone: calloutTone.nullable().default(null),
  // A Markdown subset (rules/markdown.rules.ts), plain on a heading; none on a
  // separator.
  texts,
  condition: formCondition.nullable().default(null),
});
export type FormBlock = z.infer<typeof formBlock>;

export const formGroup = z.object({
  id: z.string(),
  title: texts,
  help: texts,
  condition: formCondition.nullable().default(null),
  // 1 to 4; null on a version older than the grid, packed by `width`.
  columns: z.number().int().nullable().default(null),
  // The conversion found halves and thirds together: the rows want a look.
  mixedWidths: z.boolean().default(false),
  fields: z.array(formField).default([]),
  // Absent on what was stored before blocks: read them with `blocksOf` and
  // `orderOf` (rules/blocks.rules.ts).
  blocks: z.array(formBlock).optional(),
  // The ids of its questions and blocks, as displayed.
  order: z.array(z.string()).optional(),
});
export type FormGroup = z.infer<typeof formGroup>;

export const formDefinition = z.object({
  title: texts,
  intro: texts,
  thanks: texts,
  groups: z.array(formGroup).default([]),
});
export type FormDefinition = z.infer<typeof formDefinition>;
