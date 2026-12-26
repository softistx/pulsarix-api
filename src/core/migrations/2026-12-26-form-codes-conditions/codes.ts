// The codes and conditions of a stored definition, for
// 2026-12-26-form-codes-conditions. Frozen with it.

export interface Option {
  id: string;
  code?: string;
  label?: string;
}

export interface Field {
  id: string;
  code?: string;
  source: string;
  kind?: string | null;
  labels?: { language: string; label: string }[];
  options?: Option[];
  optionLabels?: { id: string; labels?: Field["labels"] }[];
  types?: string[];
  condition?: unknown;
}

export interface Group {
  types?: string[];
  condition?: unknown;
  fields?: Field[];
}

export interface Definition {
  groups?: Group[];
}

// The codes given so far, by question id, or question and option ids.
export type Known = Map<string, string>;

const RESERVED = [
  "title",
  "description",
  "type",
  "impact",
  "email",
  "attachments",
];
const ROOM = 46;

const slugOf = (label: string) =>
  label
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

const english = (texts: Field["labels"]) =>
  texts?.find((t) => t.language === "en" || t.language.startsWith("en-"))
    ?.label;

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

function codeFor(
  item: { code?: string },
  key: string,
  { known, taken }: { known: Known; taken: Set<string> },
  derive: () => string,
): string {
  const before = known.get(key);
  const code =
    item.code ||
    (before && !taken.has(before) ? before : undefined) ||
    derive();
  taken.add(code);
  known.set(key, code);
  return code;
}

const given = (items: { code?: string }[]) =>
  items.flatMap((item) => (item.code ? [item.code] : []));

function codedOptions(field: Field, mainIsEnglish: boolean, known: Known) {
  const options = field.options ?? [];
  const taken = new Set(given(options));
  const labels = new Map(
    (field.optionLabels ?? []).map((o) => [o.id, o.labels]),
  );
  return options.map((option) => {
    const label =
      english(labels.get(option.id)) ??
      (mainIsEnglish ? option.label : undefined);
    const code = codeFor(
      option,
      `${field.id}/${option.id}`,
      { known, taken },
      () => derived(label, "option", taken),
    );
    return { ...option, code };
  });
}

const kindOf = (kind: string | null | undefined) =>
  !kind
    ? "question"
    : kind === "singleChoice" || kind === "multiChoice"
      ? "choice"
      : kind.toLowerCase();

// `types` as the condition saying the same, and no more `types`.
function conditioned<T extends { types?: string[]; condition?: unknown }>({
  types,
  ...item
}: T) {
  const rule = { question: "type", operator: "in", values: types };
  const condition =
    item.condition ??
    (types && types.length > 0 ? { match: "all", rules: [rule] } : null);
  return { ...item, condition };
}

export function migrated(
  definition: Definition,
  mainIsEnglish: boolean,
  known: Known,
): Definition {
  const fields = (definition.groups ?? []).flatMap((g) => g.fields ?? []);
  const taken = new Set([...RESERVED, ...given(fields)]);
  const coded = (field: Field) => {
    const code =
      field.source === "custom"
        ? codeFor(field, field.id, { known, taken }, () =>
            derived(english(field.labels), kindOf(field.kind), taken),
          )
        : field.source;
    const options = codedOptions(field, mainIsEnglish, known);
    return conditioned({ ...field, code, options });
  };
  return {
    ...definition,
    groups: (definition.groups ?? []).map((group) => ({
      ...conditioned(group),
      fields: (group.fields ?? []).map(coded),
    })),
  };
}
