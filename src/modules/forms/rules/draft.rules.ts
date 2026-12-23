import { unshipped } from "../../../core/languages/languages.rules";
import type { FieldIssue } from "../../../core/shared/errors";
import { isShipped } from "../../../i18n/shipped";
import type {
  FormChoice,
  FormDefinition,
  FormField,
  FormGroup,
  LocalizedText,
  NewField,
  RequestType,
} from "../models";

// A draft as the API gives it, turned into the stored shape: texts trimmed,
// blank ones dropped, a language given twice or not shipped reported.

const DEFAULT_COLOUR = "#6b7280";

export interface TextInput {
  language: string;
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

const id = (path: string): FieldIssue => ({
  path,
  code: "forms.errors.duplicate",
});

// What a definition's texts are read with: the issues found so far, and which
// languages it may name.
interface Read {
  issues: FieldIssue[];
  accepts: (language: string) => boolean;
}

function textsOf(
  input: TextInput[] | null | undefined,
  path: string,
  { issues, accepts }: Read,
): LocalizedText[] {
  const seen = new Set<string>();
  return (input ?? []).flatMap((entry) => {
    const { language } = entry;
    if (!accepts(language)) issues.push(unshipped(path, language));
    if (seen.has(language)) issues.push(id(path));
    seen.add(language);
    const label = entry.label?.trim();
    return label ? [{ language, label }] : [];
  });
}

const choicesOf = (
  input: ChoiceInput[] | null | undefined,
  path: string,
  read: Read,
): FormChoice[] =>
  (input ?? []).map((choice) => ({
    id: choice.id,
    labels: textsOf(choice.labels, `${path}.${choice.id}`, read),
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

function fieldOf(input: FieldInput, read: Read): FormField {
  const at = `fields.${input.id}`;
  return {
    id: input.id,
    source: input.source,
    customFieldId: input.customFieldId?.toLowerCase() ?? null,
    newField: newFieldOf(input.newField),
    customField: null,
    labels: textsOf(input.labels, `${at}.labels`, read),
    helps: textsOf(input.helps, `${at}.helps`, read),
    required: input.required ?? false,
    hidden: input.hidden ?? false,
    multiline: input.multiline ?? false,
    types: input.types ?? [],
    hostKey: input.hostKey?.trim() || null,
    choices: choicesOf(input.choices, `${at}.choices`, read),
    optionLabels: choicesOf(input.optionLabels, `${at}.optionLabels`, read),
  };
}

function groupOf(input: GroupInput, read: Read): FormGroup {
  const at = `groups.${input.id}`;
  return {
    id: input.id,
    title: textsOf(input.title, `${at}.title`, read),
    help: textsOf(input.help, `${at}.help`, read),
    types: input.types ?? [],
    fields: input.fields.map((field) => fieldOf(field, read)),
  };
}

export function toDefinition(
  input: DefinitionInput,
  accepts: Read["accepts"] = isShipped,
): {
  definition: FormDefinition;
  issues: FieldIssue[];
} {
  const issues: FieldIssue[] = [];
  const read = { issues, accepts };
  const definition = {
    title: textsOf(input.title, "title", read),
    intro: textsOf(input.intro, "intro", read),
    thanks: textsOf(input.thanks, "thanks", read),
    groups: input.groups.map((group) => groupOf(group, read)),
  };
  return { definition, issues };
}
