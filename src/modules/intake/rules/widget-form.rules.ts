import type { CustomFieldDocument } from "../../fields/public";
import {
  type FormDefinition,
  type FormField,
  type FormGroup,
  type FormLanguage,
  impactChoices,
  type LocalizedText,
  textIn,
  typeChoices,
} from "../../forms/public";

// What the widget draws for a published version: texts in one language, custom
// fields as their project field is today.

export interface PublicFormChoice {
  id: string;
  label: string;
  colour: string | null;
}

export interface PublicFormField
  extends Pick<
    FormField,
    "id" | "source" | "required" | "hidden" | "multiline" | "types" | "hostKey"
  > {
  kind: Exclude<CustomFieldDocument["kind"], "person"> | null;
  label: string;
  help: string | null;
  choices: PublicFormChoice[];
}

export interface PublicFormGroup extends Pick<FormGroup, "id" | "types"> {
  title: string | null;
  help: string | null;
  fields: PublicFormField[];
}

export interface PublicFormContent {
  title: string;
  intro: string | null;
  thanks: string | null;
  groups: PublicFormGroup[];
}

// The language asked, else the form's main one.
interface Languages {
  asked: FormLanguage;
  main: FormLanguage;
}

const said = (texts: LocalizedText[], { asked, main }: Languages) =>
  textIn(texts, asked) ?? textIn(texts, main) ?? null;

const PRESET = { type: typeChoices, impact: impactChoices };

// The kept choices of `type` or `impact`, all of them when none is listed.
function fixedChoices(
  field: FormField,
  source: "type" | "impact",
  languages: Languages,
): PublicFormChoice[] {
  const presets = new Map(PRESET[source].map((one) => [one.id, one.labels]));
  const listed = field.choices.length > 0 ? field.choices : PRESET[source];
  return listed.flatMap((choice) => {
    const preset = presets.get(choice.id);
    if (!preset) return [];
    const label = said(choice.labels, languages) ?? said(preset, languages);
    return [{ id: choice.id, label: label ?? choice.id, colour: null }];
  });
}

// The options the project field has today, under the form's labels.
function optionChoices(
  field: FormField,
  current: CustomFieldDocument,
  languages: Languages,
): PublicFormChoice[] {
  const labels = new Map(field.optionLabels.map((o) => [o.id, o.labels]));
  return current.options.map((option) => {
    const id = option.id.toHexString();
    const label = said(labels.get(id) ?? [], languages) ?? option.label;
    return { id, label, colour: option.colour };
  });
}

// The field, or null when the widget cannot ask it: its project field is gone
// or archived, it picks a member, or it has nothing to choose from.
function publicField(
  field: FormField,
  projectFields: Map<string, CustomFieldDocument>,
  languages: Languages,
): PublicFormField | null {
  const { id, source, required, hidden, multiline, types, hostKey } = field;
  const shared = { id, source, required, hidden, multiline, types, hostKey };
  const help = said(field.helps, languages);
  const label = said(field.labels, languages);
  if (source === "custom") {
    const current = projectFields.get(field.customFieldId ?? "");
    if (!current || current.archivedAt || current.kind === "person") {
      return null;
    }
    const choosing = current.kind.endsWith("Choice");
    const choices = choosing ? optionChoices(field, current, languages) : [];
    if (choosing && choices.length === 0) return null;
    const kind = current.kind;
    return { ...shared, kind, help, label: label ?? current.name, choices };
  }
  const choices =
    source === "type" || source === "impact"
      ? fixedChoices(field, source, languages)
      : [];
  return { ...shared, kind: null, help, label: label ?? source, choices };
}

export function publicForm(
  definition: FormDefinition,
  projectFields: readonly CustomFieldDocument[],
  languages: Languages,
): PublicFormContent {
  const byId = new Map(projectFields.map((one) => [one.id, one]));
  const groups = definition.groups.flatMap((group) => {
    const fields = group.fields.flatMap(
      (field) => publicField(field, byId, languages) ?? [],
    );
    if (fields.length === 0) return [];
    const title = said(group.title, languages);
    const help = said(group.help, languages);
    return [{ id: group.id, types: group.types, title, help, fields }];
  });
  return {
    title: said(definition.title, languages) ?? "",
    intro: said(definition.intro, languages),
    thanks: said(definition.thanks, languages),
    groups,
  };
}
