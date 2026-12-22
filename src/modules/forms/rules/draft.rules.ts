import type { FieldIssue } from "../../../core/shared/errors";
import type {
  FormChoice,
  FormDefinition,
  FormField,
  FormGroup,
  FormLanguage,
  LocalizedText,
  NewField,
  RequestType,
} from "../models";

// A draft as the API gives it, turned into the stored shape: texts trimmed,
// blank ones dropped, a language given twice reported.

const DEFAULT_COLOUR = "#6b7280";

export interface TextInput {
  language: "EN" | "FR";
  label?: string | null;
}

export interface ChoiceInput {
  id: string;
  labels?: TextInput[] | null;
}

export interface FieldInput {
  id: string;
  source: FormField["source"];
  customFieldId?: string | null;
  newField?: {
    name?: string | null;
    kind: NewField["kind"];
    options?: { id: string; label: string; colour?: string | null }[] | null;
  } | null;
  labels?: TextInput[] | null;
  helps?: TextInput[] | null;
  required?: boolean | null;
  hidden?: boolean | null;
  multiline?: boolean | null;
  types?: RequestType[] | null;
  hostKey?: string | null;
  choices?: ChoiceInput[] | null;
  optionLabels?: ChoiceInput[] | null;
}

export interface GroupInput {
  id: string;
  title?: TextInput[] | null;
  help?: TextInput[] | null;
  types?: RequestType[] | null;
  fields: FieldInput[];
}

export interface DefinitionInput {
  title?: TextInput[] | null;
  intro?: TextInput[] | null;
  thanks?: TextInput[] | null;
  groups: GroupInput[];
}

export const languageOf = (language: "EN" | "FR"): FormLanguage =>
  language === "EN" ? "en" : "fr";

const id = (path: string): FieldIssue => ({
  path,
  code: "forms.errors.duplicate",
});

function textsOf(
  input: TextInput[] | null | undefined,
  path: string,
  issues: FieldIssue[],
): LocalizedText[] {
  const seen = new Set<FormLanguage>();
  return (input ?? []).flatMap((entry) => {
    const language = languageOf(entry.language);
    if (seen.has(language)) issues.push(id(path));
    seen.add(language);
    const label = entry.label?.trim();
    return label ? [{ language, label }] : [];
  });
}

const choicesOf = (
  input: ChoiceInput[] | null | undefined,
  path: string,
  issues: FieldIssue[],
): FormChoice[] =>
  (input ?? []).map((choice) => ({
    id: choice.id,
    labels: textsOf(choice.labels, `${path}.${choice.id}`, issues),
  }));

const newFieldOf = (input: FieldInput["newField"]): NewField | null =>
  input
    ? {
        name: input.name?.trim() || null,
        kind: input.kind,
        options: (input.options ?? []).map((option) => ({
          id: option.id,
          label: option.label.trim(),
          colour: option.colour ?? DEFAULT_COLOUR,
        })),
      }
    : null;

function fieldOf(input: FieldInput, issues: FieldIssue[]): FormField {
  const at = `fields.${input.id}`;
  return {
    id: input.id,
    source: input.source,
    customFieldId: input.customFieldId?.toLowerCase() ?? null,
    newField: newFieldOf(input.newField),
    customField: null,
    labels: textsOf(input.labels, `${at}.labels`, issues),
    helps: textsOf(input.helps, `${at}.helps`, issues),
    required: input.required ?? false,
    hidden: input.hidden ?? false,
    multiline: input.multiline ?? false,
    types: input.types ?? [],
    hostKey: input.hostKey?.trim() || null,
    choices: choicesOf(input.choices, `${at}.choices`, issues),
    optionLabels: choicesOf(input.optionLabels, `${at}.optionLabels`, issues),
  };
}

function groupOf(input: GroupInput, issues: FieldIssue[]): FormGroup {
  const at = `groups.${input.id}`;
  return {
    id: input.id,
    title: textsOf(input.title, `${at}.title`, issues),
    help: textsOf(input.help, `${at}.help`, issues),
    types: input.types ?? [],
    fields: input.fields.map((field) => fieldOf(field, issues)),
  };
}

export function toDefinition(input: DefinitionInput): {
  definition: FormDefinition;
  issues: FieldIssue[];
} {
  const issues: FieldIssue[] = [];
  const definition = {
    title: textsOf(input.title, "title", issues),
    intro: textsOf(input.intro, "intro", issues),
    thanks: textsOf(input.thanks, "thanks", issues),
    groups: input.groups.map((group) => groupOf(group, issues)),
  };
  return { definition, issues };
}
