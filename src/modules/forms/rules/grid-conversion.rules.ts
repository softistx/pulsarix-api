import type {
  FieldWidth,
  FormDefinition,
  FormField,
  FormGroup,
} from "../models";
import { isWide } from "./grid.rules";

// A group written before the grid, as a grid that renders the same: the rows
// widgets pack from `width`, then the columns and spans that give those rows.
// The data migration holds a frozen copy.

type Family = "auto" | "half" | "third";

const COLUMNS_OF: Record<Family, number> = { auto: 2, half: 2, third: 3 };

interface Item {
  field: FormField;
  span: number;
}

interface Row {
  family: Family | null;
  used: number;
  items: Item[];
}

const familyOf = (width: Exclude<FieldWidth, "full">): Family =>
  width === "twoThirds" ? "third" : width;

// Two `auto` questions that follow each other share a row; the other widths
// join a row of their family while they fit.
function packed(fields: FormField[]): Row[] {
  const rows: Row[] = [];
  let open: Row | undefined;
  for (const field of fields) {
    const width = field.width ?? "auto";
    if (width === "full" || isWide(field)) {
      rows.push({ family: null, used: 1, items: [{ field, span: 1 }] });
      open = undefined;
      continue;
    }
    const family = familyOf(width);
    const span = width === "twoThirds" ? 2 : 1;
    if (open?.family === family && open.used + span <= COLUMNS_OF[family]) {
      open.items.push({ field, span });
      open.used += span;
      continue;
    }
    open = { family, used: span, items: [{ field, span }] };
    rows.push(open);
  }
  return rows;
}

// A row with nothing to share it: full width, a lone `auto` included.
const wholeRow = ({ family, items }: Row) =>
  family === null || (family === "auto" && items.length === 1);

function columnsOf(rows: Row[]) {
  const shared = rows.filter((row) => !wholeRow(row));
  const thirds = shared.some((row) => row.family === "third");
  const halves = shared.some((row) => row.family !== "third");
  const two = halves ? 2 : 1;
  return { columns: thirds ? 3 : two, mixedWidths: thirds && halves };
}

// Each question's span and whether it must start a row: only where packing the
// spans would have put it on the row before.
function cellsOf(rows: Row[], columns: number) {
  const cells = new Map<string, { span: number; newLine: boolean }>();
  let used = 0;
  for (const row of rows) {
    for (const [at, item] of row.items.entries()) {
      const span = wholeRow(row) ? columns : item.span;
      const newLine = at === 0 && used > 0 && used + span <= columns;
      if (newLine || used + span > columns) used = 0;
      used += span;
      cells.set(item.field.id, { span, newLine });
    }
  }
  return cells;
}

// A hidden question is in no row: only the span its width asks for.
function hiddenSpan(field: FormField, columns: number) {
  if (field.width === "full" || isWide(field)) return columns;
  return field.width === "twoThirds" ? Math.min(2, columns) : 1;
}

export function gridded(group: FormGroup): FormGroup {
  if (typeof group.columns === "number") return group;
  const rows = packed(group.fields.filter((field) => !field.hidden));
  const { columns, mixedWidths } = columnsOf(rows);
  const cells = cellsOf(rows, columns);
  const fields = group.fields.map((field) => ({
    ...field,
    ...(cells.get(field.id) ?? {
      span: hiddenSpan(field, columns),
      newLine: false,
    }),
  }));
  return { ...group, columns, mixedWidths, fields };
}

export const griddedDefinition = (
  definition: FormDefinition,
): FormDefinition => ({
  ...definition,
  groups: definition.groups.map(gridded),
});
