import type { FieldIssue } from "../../../core/shared/errors";
import type {
  FormDefinition,
  FormField,
  FormGroup,
  LocalizedText,
} from "../models";
import { blockSetIssues, blocksOf, MAX_BLOCKS } from "./blocks.rules";
import { codeIssues } from "./codes.rules";
import { gridIssues } from "./grid.rules";

// What every saved draft must respect. A draft may be incomplete: the texts
// and the custom questions are checked at publication (publication.rules.ts).

export const MAX_GROUPS = 8;
export const MAX_FIELDS_PER_FORM = 30;
export const MAX_LANGUAGES = 10;
export const LABEL = 200;
export const LONG = 1000;
export const SHORT = 100;
const ID = /^[A-Za-z0-9_-]{1,50}$/;
const HOST_KEY = /^[A-Za-z][A-Za-z0-9_-]{0,49}$/;

export const CHOICE_IDS = {
  type: ["bug", "question", "suggestion"],
  impact: ["blocking", "annoying", "minor"],
} as const;

type Code = FieldIssue["code"];
const issue = (path: string, code: Code, id?: string): FieldIssue => ({
  path,
  code,
  ...(id && { params: { id } }),
});

const tooLong = (path: string, max: number, id?: string): FieldIssue => ({
  path,
  code: "validation.errors.too-long",
  params: { max, ...(id && { id }) },
});

const long = (
  texts: LocalizedText[],
  max: number,
  path: string,
  id?: string,
): FieldIssue[] =>
  texts.some((text) => text.label.length > max) ? [tooLong(path, max, id)] : [];

// The values given twice.
const repeated = (values: string[]) =>
  new Set(values.filter((value, at) => values.indexOf(value) !== at));

function choiceIssues(field: FormField, at: string): FieldIssue[] {
  const allowed: readonly string[] | undefined =
    field.source === "type" || field.source === "impact"
      ? CHOICE_IDS[field.source]
      : undefined;
  const ids = field.choices.map((choice) => choice.id);
  const bad =
    repeated(ids).size > 0 || ids.some((id) => !allowed?.includes(id));
  return [
    ...(bad
      ? [issue(`${at}.choices`, "validation.errors.invalid", field.id)]
      : []),
    ...field.choices.flatMap((choice) =>
      long(choice.labels, SHORT, `${at}.choices.${choice.id}`, field.id),
    ),
  ];
}

// A custom question's own kind and options; the other sources have none.
function questionIssues(field: FormField, at: string): FieldIssue[] {
  const issues: FieldIssue[] = [];
  const invalid = (path: string) =>
    issues.push(issue(`${at}.${path}`, "validation.errors.invalid", field.id));
  if (field.source !== "custom") {
    if (field.kind) invalid("kind");
    if (field.options.length > 0) invalid("options");
    if (field.optionLabels.length > 0) invalid("optionLabels");
    return issues;
  }
  if (field.kind === "person") invalid("kind");
  const ids = field.options.map((option) => option.id);
  if (repeated(ids).size > 0 || ids.some((id) => !ID.test(id))) {
    invalid("options");
  }
  if (field.options.some((option) => option.label.length > SHORT)) {
    issues.push(tooLong(`${at}.options`, SHORT, field.id));
  }
  return issues;
}

function placeIssues(field: FormField, group: FormGroup): FieldIssue[] {
  const at = `fields.${field.id}`;
  const issues: FieldIssue[] = [];
  const add = (path: string, code: Code) =>
    issues.push(issue(`${at}.${path}`, code, field.id));
  if (field.source === "title" || field.source === "type") {
    if (field.condition || group.condition) {
      add("condition", "forms.errors.not-limitable");
    }
  }
  if (field.source === "title") {
    if (field.hidden) add("hidden", "validation.errors.invalid");
    if (!field.required) add("required", "validation.errors.required");
  }
  if (field.hidden && !field.hostKey) {
    add("hostKey", "forms.errors.host-key-required");
  }
  if (field.hostKey && !HOST_KEY.test(field.hostKey)) {
    add("hostKey", "validation.errors.invalid");
  }
  return issues;
}

function fieldIssues(field: FormField, group: FormGroup): FieldIssue[] {
  const at = `fields.${field.id}`;
  return [
    ...(ID.test(field.id)
      ? []
      : [issue(`${at}.id`, "validation.errors.invalid", field.id)]),
    ...placeIssues(field, group),
    ...long(field.labels, LABEL, `${at}.labels`, field.id),
    ...long(field.helps, LONG, `${at}.helps`, field.id),
    ...field.optionLabels.flatMap((option) =>
      long(option.labels, SHORT, `${at}.optionLabels.${option.id}`, field.id),
    ),
    ...choiceIssues(field, at),
    ...questionIssues(field, at),
  ];
}

function groupIssues(group: FormGroup): FieldIssue[] {
  const at = `groups.${group.id}`;
  return [
    ...(ID.test(group.id)
      ? []
      : [issue(`${at}.id`, "validation.errors.invalid", group.id)]),
    ...long(group.title, LABEL, `${at}.title`, group.id),
    ...long(group.help, LONG, `${at}.help`, group.id),
    ...gridIssues(group),
    ...group.fields.flatMap((field) => fieldIssues(field, group)),
  ];
}

// The fields together: unique ids, sources and keys.
function setIssues(fields: FormField[]): FieldIssue[] {
  const twice = (keyOf: (field: FormField) => string | null, path: string) => {
    const found = repeated(fields.flatMap((field) => keyOf(field) ?? []));
    return fields
      .filter((field) => found.has(keyOf(field) ?? ""))
      .slice(1)
      .map((field) =>
        issue(`fields.${field.id}.${path}`, "forms.errors.duplicate", field.id),
      );
  };
  return [
    ...twice((f) => f.id, "id"),
    ...twice((f) => (f.source === "custom" ? null : f.source), "source"),
    ...twice((f) => f.hostKey, "hostKey"),
    ...twice((f) => f.customFieldId ?? null, "customFieldId"),
    ...(fields.some((f) => f.source === "title")
      ? []
      : [issue("groups", "forms.errors.title-field")]),
  ];
}

export const over = (path: string, count: number, max: number): FieldIssue[] =>
  count > max
    ? [
        {
          path,
          code: "validation.errors.out-of-range",
          params: { bound: "max", max },
        },
      ]
    : [];

export function structureIssues(definition: FormDefinition): FieldIssue[] {
  const { groups } = definition;
  const fields = groups.flatMap((group) => group.fields);
  const ids = repeated(groups.map((group) => group.id));
  return [
    ...over("groups", groups.length, MAX_GROUPS),
    ...over("fields", fields.length, MAX_FIELDS_PER_FORM),
    ...long(definition.title, LABEL, "title"),
    ...long(definition.intro, LONG, "intro"),
    ...long(definition.thanks, LONG, "thanks"),
    ...[...ids].map((id) =>
      issue(`groups.${id}.id`, "forms.errors.duplicate", id),
    ),
    ...groups.flatMap(groupIssues),
    ...setIssues(fields),
    ...over("blocks", groups.flatMap(blocksOf).length, MAX_BLOCKS),
    ...blockSetIssues(groups, ID),
    ...codeIssues(definition),
  ];
}
