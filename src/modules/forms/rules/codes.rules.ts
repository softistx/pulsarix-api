import type { FieldIssue } from "../../../core/shared/errors";
import type {
  FormDefinition,
  FormField,
  FormLanguage,
  LocalizedText,
} from "../models";

// The machine codes of questions and options. A predefined question's code is
// its source; a custom one's is derived once, then kept.

const CODE = /^[a-z][a-z0-9_]{0,49}$/;
// Never a custom question's: each is a predefined question's.
const RESERVED = new Set([
  "title",
  "description",
  "type",
  "impact",
  "email",
  "attachments",
]);
const KINDS: Partial<Record<NonNullable<FormField["kind"]>, string>> = {
  singleChoice: "choice",
  multiChoice: "choice",
};
const ROOM = 46;

const slugOf = (label: string) =>
  label
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

const english = (texts: LocalizedText[]) =>
  texts.find((t) => t.language === "en" || t.language.startsWith("en-"))?.label;

// A free code: the label's, else the kind and a number.
function derived(
  label: string | undefined,
  kind: string,
  taken: Set<string>,
): string {
  const slug = slugOf(label ?? "");
  const base = (/^[0-9]/.test(slug) ? `${kind}_${slug}` : slug)
    .slice(0, ROOM)
    .replace(/_+$/, "");
  if (base && !taken.has(base)) return base;
  const stem = base || kind;
  let number = base ? 2 : 1;
  while (taken.has(`${stem}_${number}`)) number += 1;
  return `${stem}_${number}`;
}

// Given codes first, then the stored ones of the same ids, then derived ones.
function assigned<T extends { id: string; code: string }>(
  items: T[],
  stored: readonly { id: string; code?: string }[],
  reserved: Iterable<string>,
  derive: (item: T, taken: Set<string>) => string,
): T[] {
  const taken = new Set([...reserved, ...items.map((item) => item.code)]);
  const kept = new Map(stored.map((item) => [item.id, item.code]));
  return items.map((item) => {
    if (item.code) return item;
    const before = kept.get(item.id);
    const code = before && !taken.has(before) ? before : derive(item, taken);
    taken.add(code);
    return { ...item, code };
  });
}

// On a linked question the options come and go with its field: a code a
// condition still names for one that is gone is not given to another.
function goneButNamed(
  field: FormField,
  before: FormField | undefined,
  definition: FormDefinition,
): string[] {
  if (!field.customFieldId) return [];
  const ids = new Set(field.options.map((option) => option.id));
  const held = new Set(
    (before?.options ?? []).flatMap((o) => (ids.has(o.id) ? [o.code] : [])),
  );
  const conditions = definition.groups.flatMap((group) => [
    group.condition,
    ...group.fields.map((one) => one.condition),
    ...(group.blocks ?? []).map((block) => block.condition),
  ]);
  return conditions
    .flatMap((condition) => condition?.rules ?? [])
    .filter((rule) => rule.question === field.code)
    .flatMap((rule) => rule.values)
    .filter((value) => !held.has(value));
}

function withOptionCodes(
  field: FormField,
  before: FormField | undefined,
  main: FormLanguage,
  reserved: string[],
): FormField {
  const labels = new Map(field.optionLabels.map((o) => [o.id, o.labels]));
  const options = assigned(
    field.options,
    before?.options ?? [],
    reserved,
    (option, taken) =>
      derived(
        english(labels.get(option.id) ?? []) ??
          (main.startsWith("en") ? option.label : undefined),
        "option",
        taken,
      ),
  );
  return { ...field, options };
}

export function withCodes(
  definition: FormDefinition,
  { main, stored }: { main: FormLanguage; stored?: FormDefinition | undefined },
): FormDefinition {
  const before = stored?.groups.flatMap((group) => group.fields) ?? [];
  const byId = new Map(before.map((field) => [field.id, field]));
  const fields = definition.groups
    .flatMap((group) => group.fields)
    .map((field) =>
      field.source === "custom" || field.code
        ? field
        : { ...field, code: field.source },
    );
  const coded = assigned(fields, before, RESERVED, (field, taken) =>
    derived(
      english(field.labels),
      field.kind ? (KINDS[field.kind] ?? field.kind.toLowerCase()) : "question",
      taken,
    ),
  );
  let at = 0;
  return {
    ...definition,
    groups: definition.groups.map((group) => ({
      ...group,
      fields: group.fields.map(() => {
        const field = coded[at++] as FormField;
        const stored = byId.get(field.id);
        const reserved = goneButNamed(field, stored, definition);
        return withOptionCodes(field, stored, main, reserved);
      }),
    })),
  };
}

const issue = (
  path: string,
  code: FieldIssue["code"],
  id: string,
): FieldIssue => ({ path, code, params: { id } });

function codeProblem(
  code: string,
  seen: Set<string>,
): FieldIssue["code"] | null {
  if (!CODE.test(code)) return "validation.errors.invalid";
  if (seen.has(code)) return "forms.errors.duplicate";
  seen.add(code);
  return null;
}

export function codeIssues(definition: FormDefinition): FieldIssue[] {
  const issues: FieldIssue[] = [];
  const seen = new Set<string>();
  for (const field of definition.groups.flatMap((group) => group.fields)) {
    const at = `fields.${field.id}`;
    // A predefined question given twice is reported as its source, once.
    const custom = field.source === "custom";
    const reserved = custom
      ? RESERVED.has(field.code)
      : field.code !== field.source;
    const problem = reserved
      ? "forms.errors.code-reserved"
      : custom
        ? codeProblem(field.code, seen)
        : null;
    if (problem) issues.push(issue(`${at}.code`, problem, field.id));
    const own = new Set<string>();
    for (const option of field.options) {
      const wrong = codeProblem(option.code, own);
      const path = `${at}.options.${option.id}.code`;
      if (wrong) issues.push(issue(path, wrong, field.id));
    }
  }
  return issues;
}
