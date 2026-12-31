import { textFor } from "../../../i18n/chain";
import type {
  FormField,
  FormGroup,
  FormLanguage,
  LocalizedText,
} from "../models";
import * as words from "./preset-texts.rules";
import { onlyTypes } from "./type-limit.rules";

// The building blocks of the presets (presets.rules.ts). A field's id is its
// source, or for a custom field the name given here.

type Predefined = Exclude<FormField["source"], "custom">;

const blank = (id: string, source: FormField["source"]): FormField => ({
  id,
  code: "",
  source,
  kind: null,
  options: [],
  labels: [],
  helps: [],
  required: false,
  hidden: false,
  multiline: false,
  width: "auto",
  span: null,
  newLine: false,
  condition: null,
  hostKey: null,
  choices: [],
  optionLabels: [],
});

// The sources that come with a help.
const HELPED = new Set(["title", "description", "email", "attachments"]);

export const predefined = (
  source: Predefined,
  more: Partial<FormField> = {},
): FormField => ({
  ...blank(source, source),
  code: source,
  labels: words.label(source),
  helps: HELPED.has(source) ? words.help(source) : [],
  required: source === "title",
  multiline: source === "description",
  condition: source === "impact" ? onlyTypes(["bug"]) : null,
  choices:
    source === "type"
      ? words.typeChoices()
      : source === "impact"
        ? words.impactChoices()
        : [],
  ...more,
});

export const custom = (
  id: string,
  labels: LocalizedText[],
  more: Partial<FormField> = {},
): FormField => ({
  ...blank(id, "custom"),
  labels,
  kind: "text",
  ...more,
});

// The "Version" choice, its options named in the form's main language.
export const version = (main: FormLanguage): FormField =>
  custom("version", words.label("version"), {
    kind: "singleChoice",
    options: words.versionOptions().map(({ id, labels }) => ({
      id,
      code: "",
      label: textFor(labels, main) ?? id,
      colour: "#6b7280",
    })),
    optionLabels: words.versionOptions(),
  });

export const group = (
  id: string,
  fields: FormField[],
  more: Partial<FormGroup> = {},
): FormGroup => ({
  id,
  title: [],
  help: [],
  condition: null,
  columns: null,
  mixedWidths: false,
  fields,
  ...more,
});
