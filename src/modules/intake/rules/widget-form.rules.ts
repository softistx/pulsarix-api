import { textFor } from "../../../i18n/chain";
import { type FieldKind, isChoice } from "../../fields/public";
import {
  blocksOf,
  effectiveSpan,
  type FormBlock,
  type FormDefinition,
  type FormField,
  type FormGroup,
  type FormLanguage,
  type LocalizedText,
  orderOf,
  type RequestType,
  typesOf,
} from "../../forms/public";
import { askable, keptChoices } from "./form-askable.rules";

// What the widget draws for a published version: texts in one language, custom
// questions as the version holds them.

export interface PublicFormChoice {
  id: string;
  code: string;
  label: string;
  colour: string | null;
}

export interface PublicFormField
  extends Pick<
    FormField,
    | "id"
    | "code"
    | "condition"
    | "source"
    | "required"
    | "hidden"
    | "multiline"
    | "width"
    | "span"
    | "newLine"
    | "hostKey"
  > {
  types: RequestType[];
  kind: Exclude<FieldKind, "person"> | null;
  label: string;
  help: string | null;
  choices: PublicFormChoice[];
}

export interface PublicFormBlock
  extends Pick<FormBlock, "id" | "kind" | "tone" | "condition"> {
  text: string | null;
}

export interface PublicFormGroup
  extends Pick<FormGroup, "id" | "condition" | "columns"> {
  types: RequestType[];
  title: string | null;
  help: string | null;
  fields: PublicFormField[];
  blocks: PublicFormBlock[];
  order: string[];
}

export interface PublicFormContent {
  title: string;
  intro: string | null;
  thanks: string | null;
  groups: PublicFormGroup[];
}

// The language asked, else the form's main one, else English.
interface Languages {
  asked: FormLanguage;
  main: FormLanguage;
}

const said = (texts: LocalizedText[], { asked, main }: Languages) =>
  textFor(texts, asked, main) ?? null;

// The kept choices of `type` or `impact`, under the form's labels.
function fixedChoices(
  field: FormField,
  source: "type" | "impact",
  languages: Languages,
): PublicFormChoice[] {
  return keptChoices(field, source).map(({ id, labels, preset }) => {
    const label = said(labels, languages) ?? said(preset, languages);
    return { id, code: id, label: label ?? id, colour: null };
  });
}

// The question's options, under the form's labels.
function optionChoices(
  field: FormField,
  languages: Languages,
): PublicFormChoice[] {
  const labels = new Map(field.optionLabels.map((o) => [o.id, o.labels]));
  return field.options.map(({ id, code, label, colour }) => ({
    id,
    code: code || id,
    label: said(labels.get(id) ?? [], languages) ?? label,
    colour,
  }));
}

// The field, or null when the widget cannot ask it (`askable`).
function publicField(
  field: FormField,
  languages: Languages,
  columns: number | null,
): PublicFormField | null {
  if (!askable(field)) return null;
  const { id, source, required, hidden, multiline, hostKey } = field;
  const condition = field.condition ?? null;
  // A version published before widths existed holds none.
  const width = field.width ?? "auto";
  const shared = {
    id,
    code: field.code || id,
    condition,
    source,
    required,
    hidden,
    multiline,
    width,
    span: columns === null ? null : effectiveSpan(field, columns),
    newLine: field.newLine ?? false,
    types: typesOf(condition),
    hostKey,
  };
  const help = said(field.helps, languages);
  const label = said(field.labels, languages);
  if (source === "custom") {
    const kind = field.kind as PublicFormField["kind"];
    const choices =
      kind && isChoice(kind) ? optionChoices(field, languages) : [];
    return { ...shared, kind, help, label: label ?? source, choices };
  }
  const choices =
    source === "type" || source === "impact"
      ? fixedChoices(field, source, languages)
      : [];
  return { ...shared, kind: null, help, label: label ?? source, choices };
}

const publicBlock = (
  { id, kind, tone, texts, condition }: FormBlock,
  languages: Languages,
): PublicFormBlock => ({
  id,
  kind,
  tone,
  text: said(texts, languages),
  condition,
});

export function publicForm(
  definition: FormDefinition,
  languages: Languages,
): PublicFormContent {
  const groups = definition.groups.flatMap((group) => {
    const columns = group.columns ?? null;
    const fields = group.fields.flatMap(
      (field) => publicField(field, languages, columns) ?? [],
    );
    if (fields.length === 0) return [];
    const title = said(group.title, languages);
    const help = said(group.help, languages);
    const condition = group.condition ?? null;
    const types = typesOf(condition);
    const { id } = group;
    const blocks = blocksOf(group).map((b) => publicBlock(b, languages));
    // A question the widget cannot ask has no place in the order either.
    const shown = new Set([...fields, ...blocks].map((item) => item.id));
    const order = orderOf(group).filter((one) => shown.has(one));
    const shared = { id, condition, types, title, help, columns };
    return [{ ...shared, fields, blocks, order }];
  });
  return {
    title: said(definition.title, languages) ?? "",
    intro: said(definition.intro, languages),
    thanks: said(definition.thanks, languages),
    groups,
  };
}
