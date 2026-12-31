// Frozen copy of the forms module's grid conversion at the time of this
// migration: it imports no module, and is never edited once merged.

type FieldWidth = "auto" | "third" | "half" | "twoThirds" | "full";

export interface StoredField {
  id: string;
  source: string;
  kind?: string | null;
  multiline?: boolean;
  options?: unknown[];
  width?: FieldWidth;
  hidden?: boolean;
}

export interface StoredGroup {
  columns?: number | null;
  fields: StoredField[];
}

const MAX_CHIPS = 4;

function isWide({ source, kind, multiline, options = [] }: StoredField) {
  if (source !== "custom") return source !== "title" && source !== "email";
  if (kind === "text") return multiline === true;
  if (kind === "number" || kind === "date") return false;
  if (kind === "singleChoice" || kind === "multiChoice") {
    return options.length <= MAX_CHIPS;
  }
  return true;
}

type Family = "auto" | "half" | "third";

const COLUMNS_OF: Record<Family, number> = { auto: 2, half: 2, third: 3 };

interface Item {
  field: StoredField;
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
function packed(fields: StoredField[]): Row[] {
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
function hiddenSpan(field: StoredField, columns: number) {
  if (field.width === "full" || isWide(field)) return columns;
  return field.width === "twoThirds" ? Math.min(2, columns) : 1;
}

// A group already holding columns is left as it is.
export function gridded(group: StoredGroup) {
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
