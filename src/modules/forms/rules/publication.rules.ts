import type { FieldIssue } from "../../../core/shared/errors";
import { optionIssues } from "../../fields/public";
import type {
  FormDefinition,
  FormField,
  FormGroup,
  FormLanguage,
  LocalizedText,
} from "../models";

// What a draft must respect to be published, beside the structural rules: the
// main language is complete, every custom question says what it is answered
// with, and the limits by type have a type field to read.

export const textIn = (texts: LocalizedText[], language: FormLanguage) =>
  texts.find((text) => text.language === language)?.label;

type Missing = (path: string, id?: string) => void;

function fieldProblems(field: FormField, main: FormLanguage, missing: Missing) {
  const at = `fields.${field.id}`;
  if (!textIn(field.labels, main)) missing(`${at}.labels`, field.id);
  const choosing = field.source === "type" || field.source === "impact";
  if (choosing && field.choices.length === 0) {
    missing(`${at}.choices`, field.id);
  }
  if (field.helps.length > 0 && !textIn(field.helps, main)) {
    missing(`${at}.helps`, field.id);
  }
  for (const choice of field.choices) {
    if (!textIn(choice.labels, main)) {
      missing(`${at}.choices.${choice.id}`, field.id);
    }
  }
  for (const option of field.optionLabels) {
    if (option.labels.length > 0 && !textIn(option.labels, main)) {
      missing(`${at}.optionLabels.${option.id}`, field.id);
    }
  }
}

function groupProblems(group: FormGroup, main: FormLanguage, missing: Missing) {
  for (const key of ["title", "help"] as const) {
    if (group[key].length > 0 && !textIn(group[key], main)) {
      missing(`groups.${group.id}.${key}`, group.id);
    }
  }
  for (const field of group.fields) fieldProblems(field, main, missing);
}

// A custom question has a kind, and a choice has its options.
function questionProblems(definition: FormDefinition): FieldIssue[] {
  return definition.groups
    .flatMap((group) => group.fields)
    .filter((field) => field.source === "custom")
    .flatMap((field) => {
      const problems: FieldIssue[] = field.kind
        ? optionIssues(field.kind, field.options)
        : [{ path: "kind", code: "validation.errors.required" }];
      return problems.map((problem) => ({
        ...problem,
        path: `fields.${field.id}.${problem.path}`,
        params: { ...problem.params, id: field.id },
      }));
    });
}

// A limit by request type needs a type field the reporter sees.
function limitProblems(definition: FormDefinition): FieldIssue[] {
  const fields = definition.groups.flatMap((group) => group.fields);
  if (fields.some((f) => f.source === "type" && !f.hidden)) return [];
  const required = (path: string, id: string): FieldIssue => ({
    path,
    code: "forms.errors.type-field-required",
    params: { id },
  });
  return definition.groups.flatMap((group) => [
    ...(group.types.length > 0
      ? [required(`groups.${group.id}.types`, group.id)]
      : []),
    ...group.fields
      .filter((field) => field.types.length > 0)
      .map((field) => required(`fields.${field.id}.types`, field.id)),
  ]);
}

export function publicationIssues(
  definition: FormDefinition,
  main: FormLanguage,
): FieldIssue[] {
  const issues: FieldIssue[] = [];
  const missing: Missing = (path, id) => {
    issues.push({
      path,
      code: "validation.errors.required",
      ...(id && { params: { id } }),
    });
  };
  if (!textIn(definition.title, main)) missing("title");
  for (const key of ["intro", "thanks"] as const) {
    if (definition[key].length > 0 && !textIn(definition[key], main)) {
      missing(key);
    }
  }
  for (const group of definition.groups) groupProblems(group, main, missing);
  return [
    ...issues,
    ...questionProblems(definition),
    ...limitProblems(definition),
  ];
}
