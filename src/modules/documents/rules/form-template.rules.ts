// What a published form becomes on paper: its texts in one language and, for
// each question, the document fields that take its answer.
import type { FormDefinition, FormGroup } from "../../forms/public";
import type { FieldKind } from "../models";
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
}

export interface FormSection {
  title: string;
  help: string;
  questions: FormQuestion[];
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
}

export interface FormWords {
  language: string;
  mainLanguage: string;
  // The signature field's label.
  signature: string;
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

function sectionOf(
  group: FormGroup,
  words: FormWords,
  taken: Set<string>,
  content: Pick<FormContent, "skipped" | "conditional">,
): FormSection {
  const questions = group.fields.flatMap((field): FormQuestion[] => {
    const label = said(field.labels, words) || field.code || field.id;
    const name = { questionId: field.id, label };
    const options = optionsOf(field, words);
    const shape = field.hidden ? "hidden" : shapeOf(field, options);
    if (typeof shape === "string" && shape !== "boxes") {
      content.skipped.push({ ...name, reason: shape });
      return [];
    }
    const conditional = [group, field].some(
      (one) => (one.condition?.rules.length ?? 0) > 0,
    );
    if (conditional) content.conditional.push(name);
    const required = field.required && !conditional;
    const asked = { id: field.id, label, required, options };
    const inputs = inputsOf(shape, asked, taken);
    const help = said(field.helps, words);
    return [{ label, help, marked: required, inputs }];
  });
  const title = said(group.title, words);
  return { title, help: said(group.help, words), questions };
}

export function formContent(
  definition: FormDefinition,
  words: FormWords,
): FormContent {
  const taken = new Set<string>();
  const left: Pick<FormContent, "skipped" | "conditional"> = {
    skipped: [],
    conditional: [],
  };
  const sections = definition.groups
    .map((group) => sectionOf(group, words, taken, left))
    .filter((section) => section.questions.length > 0);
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
