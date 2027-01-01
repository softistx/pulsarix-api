import type { FieldWidth, FormField, FormGroup } from "../models";
import type { FieldInput, GroupInput } from "./draft.rules";
import { effectiveSpan, isWide, spanFor, widthOf } from "./grid.rules";
import { gridded } from "./grid-conversion.rules";

// The grid of a saved group. `group` is what was sent, `width` included and no
// grid yet; `stored` is the draft's group of the same id.

const sentGrid = ({ columns, fields }: GroupInput) =>
  typeof columns === "number" ||
  fields.some(
    (field) =>
      typeof field.span === "number" || typeof field.newLine === "boolean",
  );

const layoutOf = ({ columns, fields }: FormGroup) => [
  columns,
  ...fields.map(({ id, span, newLine }) => `${id} ${span} ${newLine}`),
];

// Whether someone laid the grid out, rather than its widths.
const authored = (stored: FormGroup) =>
  !Bun.deepEquals(
    layoutOf(stored),
    layoutOf(gridded({ ...stored, columns: null })),
  );

// For a caller that knows widths only: a question whose width did not change
// keeps its place; a changed one the columns cannot say repacks the group.
function keptGrid(group: FormGroup, stored: FormGroup, columns: number) {
  const before = new Map(stored.fields.map((field) => [field.id, field]));
  const fields: FormField[] = [];
  for (const field of group.fields) {
    const old = before.get(field.id);
    const kept = old && old.width === field.width ? old.span : null;
    const asked = field.width === "auto" ? 1 : spanFor(field.width, columns);
    const span = kept ?? (isWide(field) ? columns : asked);
    if (span === undefined) return null;
    const placed = { ...field, span, newLine: old?.newLine ?? false };
    fields.push({ ...placed, span: effectiveSpan(placed, columns) });
  }
  return { ...group, columns, mixedWidths: stored.mixedWidths, fields };
}

function fromWidths(group: FormGroup, stored: FormGroup | undefined) {
  const packed = gridded(group);
  if (!stored) return packed;
  if (authored(stored)) {
    const kept = keptGrid(group, stored, stored.columns ?? 1);
    if (kept) return kept;
  }
  // A flag once cleared stays so while the widths are still mixed.
  const cleared =
    !stored.mixedWidths && gridded({ ...stored, columns: null }).mixedWidths;
  return { ...packed, mixedWidths: packed.mixedWidths && !cleared };
}

// A span the caller left out: the stored one unless its width changed.
function spanOf(
  input: FieldInput,
  old: FormField | undefined,
  columns: number,
) {
  if (typeof input.span === "number") return input.span;
  const unchanged = !input.width || input.width === old?.width;
  if (old && unchanged) return Math.min(old.span ?? 1, columns);
  return spanFor(input.width ?? "auto", columns) ?? 1;
}

// `width` follows the grid, and stays as stored while the place does.
function widthFor(
  span: number,
  columns: number,
  old: FormField | undefined,
  oldColumns: number | null | undefined,
): FieldWidth {
  if (old && old.span === span && oldColumns === columns) return old.width;
  return widthOf(span, columns);
}

function sent(
  group: FormGroup,
  input: GroupInput,
  stored: FormGroup | undefined,
): FormGroup {
  const columns =
    input.columns ?? stored?.columns ?? gridded(group).columns ?? 1;
  const before = new Map(stored?.fields.map((field) => [field.id, field]));
  const inputs = new Map(input.fields.map((field) => [field.id, field]));
  const fields = group.fields.map((field) => {
    const given = inputs.get(field.id) as FieldInput;
    const old = before.get(field.id);
    const span = isWide(field) ? columns : spanOf(given, old, columns);
    const newLine = given.newLine ?? old?.newLine ?? false;
    const width = widthFor(span, columns, old, stored?.columns);
    return { ...field, span, newLine, width };
  });
  const mixedWidths = stored?.mixedWidths ?? false;
  return { ...group, columns, mixedWidths, fields };
}

export function withGrid(
  group: FormGroup,
  input: GroupInput,
  stored: FormGroup | undefined,
): FormGroup {
  const before = stored && gridded(stored);
  const saved = sentGrid(input)
    ? sent(group, input, before)
    : fromWidths(group, before);
  return input.mixedWidths === false ? { ...saved, mixedWidths: false } : saved;
}
