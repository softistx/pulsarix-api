// A group's grid as paper takes it: how many columns A4 keeps usable, and the
// rows its questions fall in. Nothing is drawn here.

// How a question stands in its group's grid.
export interface GridCell {
  // The columns it asks for.
  span: number;
  // Starts a row, even where it would fit on the one before.
  newLine: boolean;
  // Takes the whole row whatever its span.
  full: boolean;
  // Readable in a narrow column: a date, a number or a check box.
  short: boolean;
}

export interface PlacedCell {
  // The question's position in its section.
  at: number;
  column: number;
  span: number;
}

// Past two columns, a narrow one holds only short answers.
function printedColumns(columns: number, cells: readonly GridCell[]) {
  if (columns <= 2) return columns;
  return cells.every((cell) => cell.full || cell.short) ? columns : 2;
}

// The questions in order, row by row, as a form packs them on screen.
// `breaks` are the positions something else comes before, which ends a row.
export function gridRows(
  cells: readonly GridCell[],
  columns: number,
  breaks: ReadonlySet<number> = new Set(),
) {
  const printed = printedColumns(columns, cells);
  const rows: PlacedCell[][] = [];
  let used = 0;
  for (const [at, cell] of cells.entries()) {
    const span = cell.full ? printed : Math.min(cell.span, printed);
    const starts = cell.newLine || breaks.has(at) || used + span > printed;
    if (starts || rows.length === 0) {
      rows.push([]);
      used = 0;
    }
    rows.at(-1)?.push({ at, column: used, span });
    used += span;
  }
  return { columns: printed, rows };
}
