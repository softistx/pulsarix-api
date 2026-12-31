import type { FieldIssue } from "../../../core/shared/errors";
import type { FieldWidth, FormField, FormGroup } from "../models";

// A group's grid: 1 to MAX_COLUMNS columns on a wide form, a span per question.
// `width` is what widgets older than the grid pack by.

export const MAX_COLUMNS = 4;

// Choices up to this many are drawn as chips, more as a single-line select.
const MAX_CHIPS = 4;

type Drawn = Pick<FormField, "source" | "kind" | "multiline" | "options">;

// What always takes the whole row: the description, type, impact, files, a
// long text and choice chips.
export function isWide({ source, kind, multiline, options }: Drawn): boolean {
  if (source !== "custom") return source !== "title" && source !== "email";
  if (kind === "text") return multiline;
  if (kind === "number" || kind === "date") return false;
  if (kind === "singleChoice" || kind === "multiChoice") {
    return options.length <= MAX_CHIPS;
  }
  return true;
}

export const effectiveSpan = (
  field: Drawn & Pick<FormField, "span">,
  columns: number,
) => (isWide(field) ? columns : Math.min(field.span ?? 1, columns));

// The nearest width an older widget knows.
export function widthOf(span: number, columns: number): FieldWidth {
  if (span >= columns) return "full";
  const share = span / columns;
  if (share > 0.6) return "twoThirds";
  return share >= 0.45 ? "half" : "third";
}

// The span that says `width` in this many columns, when there is one.
export const spanFor = (width: FieldWidth, columns: number) =>
  Array.from({ length: columns }, (_, at) => at + 1).find(
    (span) => widthOf(span, columns) === width,
  );

const outOfRange = (path: string, max: number): FieldIssue => ({
  path,
  code: "validation.errors.out-of-range",
  params: { bound: "max", max },
});

const within = (value: number, max: number) =>
  Number.isInteger(value) && value >= 1 && value <= max;

export function gridIssues({ id, columns, fields }: FormGroup): FieldIssue[] {
  if (typeof columns !== "number") return [];
  if (!within(columns, MAX_COLUMNS)) {
    return [outOfRange(`groups.${id}.columns`, MAX_COLUMNS)];
  }
  return fields
    .filter((field) => !isWide(field) && !within(field.span ?? 1, columns))
    .map((field) => outOfRange(`fields.${field.id}.span`, columns));
}
