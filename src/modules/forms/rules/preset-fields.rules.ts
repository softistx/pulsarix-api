import { textFor } from "../../../i18n/chain";
import type {
  FormField,
  FormGroup,
  FormLanguage,
  LocalizedText,
  NewField,
} from "../models";
import * as words from "./preset-texts.rules";

// The building blocks of the presets (presets.rules.ts). A field's id is its
// source, or for a custom field the name given here.

type Predefined = Exclude<FormField["source"], "custom">;

const blank = (id: string, source: FormField["source"]): FormField => ({
  id,
  source,
  customFieldId: null,
  newField: null,
  customField: null,
  labels: [],
  helps: [],
  required: false,
  hidden: false,
  multiline: false,
  types: [],
  hostKey: null,
  choices: [],
  optionLabels: [],
});

const usualHelps: Partial<Record<Predefined, LocalizedText[]>> = {
  title: words.helps.title,
  description: words.helps.description,
  email: words.helps.email,
  attachments: words.helps.attachments,
};

export const predefined = (
  source: Predefined,
  more: Partial<FormField> = {},
): FormField => ({
  ...blank(source, source),
  labels: words.labels[source],
  helps: usualHelps[source] ?? [],
  required: source === "title",
  multiline: source === "description",
  types: source === "impact" ? ["bug"] : [],
  choices:
    source === "type"
      ? words.typeChoices
      : source === "impact"
        ? words.impactChoices
        : [],
  ...more,
});

export const custom = (
  id: string,
  labels: LocalizedText[],
  newField: Partial<NewField> = {},
  more: Partial<FormField> = {},
): FormField => ({
  ...blank(id, "custom"),
  labels,
  newField: { name: null, kind: "text", options: [], ...newField },
  ...more,
});

// The "Version" choice, its options named in the form's main language.
export const version = (main: FormLanguage): FormField =>
  custom(
    "version",
    words.labels.version,
    {
      kind: "singleChoice",
      options: words.versionOptions.map(({ id, labels }) => ({
        id,
        label: textFor(labels, main) ?? id,
        colour: "#6b7280",
      })),
    },
    { optionLabels: words.versionOptions },
  );

export const group = (
  id: string,
  fields: FormField[],
  more: Partial<FormGroup> = {},
): FormGroup => ({ id, title: [], help: [], types: [], fields, ...more });
