// What a published form becomes on paper: its texts in one language and, for
// each question, the document fields that take its answer.
import {
  type FormDefinition,
  type FormField,
  type FormGroup,
  isWide,
} from "../../forms/public";
import type { FieldKind } from "../models";
import type { GridCell } from "./form-grid.rules";
import {
  type BlockName,
  type CalloutTone,
  type FormNote,
  notesOf,
  noteTexts,
} from "./form-notes.rules";
import { cut, optionsOf, type Shape, said, shapeOf } from "./form-shapes.rules";

export type SkipReason =
  "hidden" | "attachments" | "person" | "noChoices" | "unsupported";

// One field to place. `caption` is the text printed beside a box to tick.
export interface FormInput {
  id: string;
  kind: FieldKind;
  label: string;
  required: boolean;
  options: string[];
  caption?: string;
}

export interface FormQuestion {
  label: string;
  help: string;
  // Printed with the mark of a required answer.
  marked: boolean;
  inputs: FormInput[];
  // Where it stands in its section's grid, when the section has one.
  cell?: GridCell;
}

export interface FormSection {
  title: string;
  help: string;
  questions: FormQuestion[];
  // The form's blocks, in order, each placed among the questions.
  notes?: FormNote[];
  // Of a group of two columns or more.
  columns?: number;
}

interface QuestionName {
  questionId: string;
  label: string;
}

export interface FormContent {
  title: string;
  intro: string;
  sections: FormSection[];
  signature: FormInput;
  skipped: (QuestionName & { reason: SkipReason })[];
  conditional: QuestionName[];
  conditionalBlocks: BlockName[];
}

export interface FormWords {
  language: string;
  mainLanguage: string;
  // The signature field's label.
  signature: string;
  // The word printed on a callout of each tone.
  callouts: Record<CalloutTone, string>;
}

// An id no other field of the document has.
function freshId(wanted: string, taken: Set<string>) {
  let id = wanted;
  for (let n = 2; taken.has(id); n += 1) id = `${wanted}-${n}`;
  taken.add(id);
  return id;
}

interface Asked {
  id: string;
  label: string;
  required: boolean;
  options: string[];
}

function inputsOf(
  shape: Exclude<Shape, SkipReason>,
  asked: Asked,
  taken: Set<string>,
): FormInput[] {
  const { id, label, required } = asked;
  if (shape !== "boxes") {
    const fieldId = freshId(id, taken);
    return [{ id: fieldId, label: cut(label), required, ...shape }];
  }
  // One box per option, none required: "at least one" cannot be asked.
  return asked.options.map((option, i) => ({
    id: freshId(`${id}_${i + 1}`, taken),
    kind: "checkbox",
    label: cut(`${label} – ${option}`),
    required: false,
    options: [],
    caption: option,
  }));
}

// What takes the whole row on paper besides what does on screen: a long text
// and a list of boxes.
function cellOf(field: FormField, shape: Shape, broke: boolean): GridCell {
  const boxes = shape === "boxes";
  const kind = typeof shape === "string" ? null : shape.kind;
  return {
    span: field.span ?? 1,
    newLine: broke || field.newLine === true,
    full: isWide(field) || boxes || kind === "long_text",
    short: kind === "date" || kind === "checkbox" || field.kind === "number",
  };
}

type Left = Pick<FormContent, "skipped" | "conditional" | "conditionalBlocks">;

function sectionOf(
  group: FormGroup,
  words: FormWords,
  taken: Set<string>,
  content: Left,
): FormSection {
  const printed = new Set<string>();
  const columns = group.columns ?? 1;
  // A question left out of the paper still ends the row it ends on screen.
  let broke = false;
  const questions = group.fields.flatMap((field): FormQuestion[] => {
    const label = said(field.labels, words) || field.code || field.id;
    const name = { questionId: field.id, label };
    const options = optionsOf(field, words);
    const shape = field.hidden ? "hidden" : shapeOf(field, options);
    if (typeof shape === "string" && shape !== "boxes") {
      content.skipped.push({ ...name, reason: shape });
      broke ||= !field.hidden && (isWide(field) || field.newLine === true);
      return [];
    }
    const conditional = [group, field].some(
      (one) => (one.condition?.rules.length ?? 0) > 0,
    );
    if (conditional) content.conditional.push(name);
    printed.add(field.id);
    const required = field.required && !conditional;
    const asked = { id: field.id, label, required, options };
    const inputs = inputsOf(shape, asked, taken);
    const help = said(field.helps, words);
    const question = { label, help, marked: required, inputs };
    if (columns < 2) return [question];
    const cell = cellOf(field, shape, broke);
    broke = false;
    return [{ ...question, cell }];
  });
  const title = said(group.title, words);
  const { notes, conditional } = notesOf(group, words, printed);
  content.conditionalBlocks.push(...conditional);
  const help = said(group.help, words);
  const section: FormSection = { title, help, questions };
  if (columns > 1) section.columns = columns;
  return notes.length > 0 ? { ...section, notes } : section;
}

export function formContent(
  definition: FormDefinition,
  words: FormWords,
): FormContent {
  const taken = new Set<string>();
  const left: Left = {
    skipped: [],
    conditional: [],
    conditionalBlocks: [],
  };
  const sections = definition.groups
    .map((group) => sectionOf(group, words, taken, left))
    .filter((section) => section.questions.length > 0 || section.notes);
  return {
    title: said(definition.title, words),
    intro: said(definition.intro, words),
    sections,
    signature: {
      id: freshId("signature", taken),
      kind: "signature",
      label: words.signature,
      required: true,
      options: [],
    },
    ...left,
  };
}

// Every text of the content that the document prints or a field offers.
export const printedTexts = (content: FormContent): string[] => [
  content.title,
  content.intro,
  content.signature.label,
  ...content.sections.flatMap((section) => [
    section.title,
    section.help,
    ...(section.notes ?? []).flatMap(noteTexts),
    ...section.questions.flatMap((question) => [
      question.label,
      question.help,
      ...question.inputs.flatMap((input) => [
        input.label,
        input.caption ?? "",
        ...input.options,
      ]),
    ]),
  ]),
];
