import { describe, expect, test } from "bun:test";
import { type GridCell, gridRows } from "./form-grid.rules";

const cell = (more: Partial<GridCell> = {}): GridCell => ({
  span: 1,
  newLine: false,
  full: false,
  short: false,
  ...more,
});

// Each row as `position:column+span`.
const packed = (...args: Parameters<typeof gridRows>) =>
  gridRows(...args).rows.map((row) =>
    row.map(({ at, column, span }) => `${at}:${column}+${span}`).join(" "),
  );

describe("gridRows", () => {
  test("fills each row with the spans that fit, the rest overflowing", () => {
    const cells = [cell(), cell(), cell(), cell({ span: 2 }), cell()];
    expect(packed(cells, 2)).toEqual([
      "0:0+1 1:1+1",
      "2:0+1",
      "3:0+2",
      "4:0+1",
    ]);
  });

  test("starts a row on a new line, a full question or a break", () => {
    const cells = [cell(), cell({ newLine: true }), cell({ full: true })];
    expect(packed(cells, 2)).toEqual(["0:0+1", "1:0+1", "2:0+2"]);
    expect(packed([cell(), cell()], 2, new Set([1]))).toEqual([
      "0:0+1",
      "1:0+1",
    ]);
  });

  test("never gives a question more columns than there are", () => {
    expect(packed([cell({ span: 4 })], 2)).toEqual(["0:0+2"]);
  });

  test("keeps 3 and 4 columns for short answers only", () => {
    const short = cell({ short: true });
    const full = cell({ full: true });
    expect(gridRows([short, short, short, full], 4).columns).toBe(4);
    expect(gridRows([short, short], 3).columns).toBe(3);
    const mixed = [short, cell({ span: 3 }), short];
    expect(gridRows(mixed, 4).columns).toBe(2);
    expect(packed(mixed, 4)).toEqual(["0:0+1", "1:0+2", "2:0+1"]);
    expect(gridRows([cell()], 2).columns).toBe(2);
  });

  test("has no row without a question", () => {
    expect(gridRows([], 3).rows).toEqual([]);
  });
});
