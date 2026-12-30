import { csvFileName, csvText, decimalHours } from "../../../core/shared/csv";

export interface Statement {
  fileName: string;
  content: string;
}

interface StatementLine {
  projectKey: string;
  issueKey: string;
  title: string;
  seconds: number;
  // None for time with no rate.
  billedSeconds?: number;
  rate?: number;
  amount?: number;
}

export interface StatementSource {
  from: string;
  to: string;
  currency: string;
  lines: readonly StatementLine[];
  unpriced?: readonly StatementLine[];
  seconds: number;
  billedSeconds: number;
  amount: number;
}

const COLUMNS = [
  "project",
  "ticket",
  "title",
  "hours",
  "billed-hours",
  "rate",
  "amount",
  "currency",
];

// A minor-unit amount in the currency's units, as many decimals as it has.
export function decimalAmount(amount: number, currency: string): string {
  const { maximumFractionDigits: digits = 2 } = new Intl.NumberFormat("en", {
    style: "currency",
    currency,
  }).resolvedOptions();
  return (amount / 10 ** digits).toFixed(digits);
}

// The statement of a billing as CSV; `word` words the columns. Time with no
// rate has no billed hours and no amount.
export function statementOf(
  source: StatementSource,
  word: (key: string) => string,
): Statement {
  const { currency } = source;
  const money = (value: number | undefined) =>
    value === undefined ? "" : decimalAmount(value, currency);
  const hours = (value: number | undefined) =>
    value === undefined ? "" : decimalHours(value);
  const rows = [...source.lines, ...(source.unpriced ?? [])].map((line) => [
    line.projectKey,
    line.issueKey,
    line.title,
    hours(line.seconds),
    hours(line.billedSeconds),
    money(line.rate),
    money(line.amount),
    currency,
  ]);
  const total = [
    word("total"),
    "",
    "",
    hours(source.seconds),
    hours(source.billedSeconds),
    "",
    money(source.amount),
    currency,
  ];
  return {
    fileName: csvFileName(word("file"), source.from, source.to),
    content: csvText([COLUMNS.map(word), ...rows, total]),
  };
}
