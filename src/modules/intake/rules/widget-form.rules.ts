import { textFor } from "../../../i18n/chain";
import type { CustomFieldDocument } from "../../fields/public";
import type {
  FormDefinition,
  FormField,
  FormGroup,
  FormLanguage,
  LocalizedText,
} from "../../forms/public";
import { askable, keptChoices } from "./form-askable.rules";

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
    return { id, label: label ?? id, colour: null };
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

// The field, or null when the widget cannot ask it (`askable`).
function publicField(
  field: FormField,
  projectFields: Map<string, CustomFieldDocument>,
  languages: Languages,
): PublicFormField | null {
  if (!askable(field, projectFields)) return null;
  const { id, source, required, hidden, multiline, types, hostKey } = field;
  const shared = { id, source, required, hidden, multiline, types, hostKey };
  const help = said(field.helps, languages);
  const label = said(field.labels, languages);
  if (source === "custom") {
    const current = projectFields.get(
      field.customFieldId ?? "",
    ) as CustomFieldDocument;
    const kind = current.kind as PublicFormField["kind"];
    const choices = current.kind.endsWith("Choice")
      ? optionChoices(field, current, languages)
      : [];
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
