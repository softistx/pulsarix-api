// How a question of a form is answered on paper: its texts as printed, its
// choices, and the kind of field that takes the answer.
import { textFor } from "../../../i18n/chain";
import {
  type FormField,
  keptChoices,
  type LocalizedText,
} from "../../forms/public";
import type { FieldKind } from "../models";
import type { FormWords, SkipReason } from "./form-template.rules";
import { MAX_LABEL, MAX_OPTIONS } from "./templates.rules";

// Pictures a label is decorated with, which the document's font does not draw.
const DECORATION = /(?![©®™])\p{Extended_Pictographic}|\u{FE0F}|\u{200D}/gu;

// A text without what the font does not draw, its spacing as written.
export const printable = (text: string) =>
  text.replace(DECORATION, "").replace(/\r\n?/g, "\n");

const clean = (text: string) =>
  printable(text)
    .replace(/[^\S\n]+/g, " ")
    .trim();

export const said = (texts: readonly LocalizedText[], words: FormWords) =>
  clean(textFor(texts, words.language, words.mainLanguage) ?? "");

export const cut = (text: string) => text.slice(0, MAX_LABEL).trim();

// `over` first, then `under` for the languages it does not have.
const layered = (
  over: readonly LocalizedText[],
  under: readonly LocalizedText[],
) => [
  ...over,
  ...under.filter((one) => over.every((o) => o.language !== one.language)),
];

// The choices of a question as a document offers them: trimmed, told apart.
export function optionsOf(field: FormField, words: FormWords): string[] {
  const texts =
    field.source === "type" || field.source === "impact"
      ? keptChoices(field, field.source).map((choice) =>
          layered(choice.labels, choice.preset),
        )
      : field.options.map((option) =>
          layered(
            field.optionLabels.find((o) => o.id === option.id)?.labels ?? [],
            [{ language: words.mainLanguage, label: option.label }],
          ),
        );
  const labels = texts.map((text) => cut(said(text, words)));
  return [...new Set(labels.filter(Boolean))].slice(0, MAX_OPTIONS);
}

export type Shape =
  { kind: FieldKind; options: string[] } | "boxes" | SkipReason;

const plain = (kind: FieldKind): Shape => ({ kind, options: [] });

const writing = (field: FormField): Shape =>
  plain(field.multiline ? "long_text" : "text");

function chosen(options: string[], shape: Shape): Shape {
  return options.length > 0 ? shape : "noChoices";
}

function customShape(field: FormField, options: string[]): Shape {
  const { kind } = field;
  switch (kind) {
    case "text":
      return writing(field);
    case "number":
      return plain("text");
    case "date":
      return plain("date");
    case "singleChoice":
      return chosen(options, { kind: "choice", options });
    case "multiChoice":
      return chosen(options, "boxes");
    case "person":
      return "person";
    case null:
      return "unsupported";
    default:
      return kind satisfies never;
  }
}

export function shapeOf(field: FormField, options: string[]): Shape {
  const { source } = field;
  switch (source) {
    case "title":
    case "email":
      return plain("text");
    case "description":
      return writing(field);
    case "type":
    case "impact":
      return chosen(options, { kind: "choice", options });
    case "attachments":
      return "attachments";
    case "custom":
      return customShape(field, options);
    default:
      return source satisfies never;
  }
}
