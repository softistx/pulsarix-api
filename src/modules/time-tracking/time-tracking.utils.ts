// A cell a spreadsheet would read as a formula starts with one of these.
const FORMULA = /^[=+\-@\t\r]/;

// One CSV field (RFC 4180), always quoted; a formula is kept as text.
export function csvCell(value: string): string {
  const safe = FORMULA.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

// The text of a CSV file, with the byte order mark Excel reads accents by.
export const csvText = (rows: readonly (readonly string[])[]) =>
  `\uFEFF${rows.map((row) => `${row.map(csvCell).join(",")}\r\n`).join("")}`;

export const decimalHours = (seconds: number) => (seconds / 3600).toFixed(2);

// The names of the labels `ids` holds, in the order of `labels`.
export const labelNames = (
  labels: readonly { id: string; name: string }[],
  ids: readonly { toHexString(): string }[],
) => {
  const held = new Set(ids.map((id) => id.toHexString()));
  return labels
    .filter((label) => held.has(label.id))
    .map((label) => label.name)
    .join(", ");
};

// The name of the export: the word, then the days asked for.
export const csvFileName = (
  word: string,
  from: string | null | undefined,
  to: string | null | undefined,
) => `${[word, from, to].filter(Boolean).join("-")}.csv`;

// `items` by the place of their key in `order` (a key it lacks goes last),
// keeping the order they had within one key.
export function inGroupOrder<T>(
  items: readonly T[],
  order: readonly string[],
  keyOf: (item: T) => string,
): T[] {
  const place = new Map(order.map((key, index) => [key, index]));
  const of = (item: T) => place.get(keyOf(item)) ?? order.length;
  return [...items].sort((a, b) => of(a) - of(b));
}
