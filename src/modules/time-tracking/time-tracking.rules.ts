import type { FieldChange } from "../../core/shared/changes";
import { addDays } from "../../core/shared/days";
import { notYourTime } from "./time-tracking.errors";
import type { TimeEntryDocument } from "./time-tracking.model";

export interface TimeTotals {
  ownSeconds: number;
  totalSeconds: number;
  mySeconds: number;
}

// What is left of the estimate once the issue's own time is taken off: null
// without an estimate, 0 once it is exceeded.
export const remainingSeconds = (
  estimateHours: number | null | undefined,
  ownSeconds: number,
) =>
  typeof estimateHours === "number"
    ? Math.max(0, Math.round(estimateHours * 3600) - ownSeconds)
    : null;

// A note as stored: trimmed, null when blank.
export const noteOf = (note: string | null | undefined) => note?.trim() || null;

type Logged = Pick<TimeEntryDocument, "date" | "durationSeconds" | "accountId">;

const written = (entry: Logged | null) =>
  entry ? `${entry.date} ${entry.durationSeconds}s` : null;

// The history of one entry's change: its day and length, and whose time it is.
// The note is left out: the history is read by every member.
export const entryChanges = (
  from: Logged | null,
  to: Logged | null,
): FieldChange[] => [
  { field: "time", from: written(from), to: written(to) },
  {
    field: "timeAccountId",
    from: from?.accountId ?? null,
    to: to?.accountId ?? null,
  },
];

// The history of time moved between issues: the total, on each side.
export const movedChanges = (
  seconds: number,
  side: "from" | "to",
): FieldChange[] => [
  {
    field: "time",
    from: side === "from" ? `${seconds}s` : null,
    to: side === "to" ? `${seconds}s` : null,
  },
];

// Someone else's entry in the history of an issue says only that it changed,
// unless the reader manages time.
export function redactedChanges<C extends FieldChange>(
  changes: readonly C[],
  viewerId: string,
  managesTime: boolean,
): readonly (C | FieldChange)[] {
  const whose = changes.find((change) => change.field === "timeAccountId");
  const owner = whose?.to ?? whose?.from;
  if (!owner || owner === viewerId || managesTime) return changes;
  return changes.map(({ field }) => ({ field, from: null, to: null }));
}

// The bounds of one entry, in seconds.
const SHORTEST = 60;
const LONGEST = 86_400;

// How long a timer runs before its owner is told, in milliseconds.
export const LONG_TIMER_MS = 10 * 3_600_000;

export type TimerOutcome = "saved" | "capped" | "tooShort" | "unsaved";

// What a timer stopped at `now` saves: nothing under a minute, a day at most.
export function timedSpan(
  startedAt: Date,
  now: Date,
): { seconds: number; outcome: "saved" | "capped" | "tooShort" } {
  const elapsed = Math.floor((now.getTime() - startedAt.getTime()) / 1000);
  if (elapsed < SHORTEST) return { seconds: 0, outcome: "tooShort" };
  if (elapsed > LONGEST) return { seconds: LONGEST, outcome: "capped" };
  return { seconds: elapsed, outcome: "saved" };
}

// Whose entries a read may show: the accounts asked for, or null for
// everyone's. A member without `time:manage` reads their own only, and naming
// anyone else is refused as writing their time would be.
export function readableAccounts(
  asked: readonly string[] | null | undefined,
  { viewerId, manages }: { viewerId: string; manages: boolean },
): string[] | null {
  const wanted = asked?.length ? [...new Set(asked)] : null;
  if (manages) return wanted;
  if (wanted?.some((accountId) => accountId !== viewerId)) throw notYourTime();
  return [viewerId];
}

// The seven days, Monday to Sunday, of the week holding `day`.
export function weekOf(day: string): string[] {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  const monday = addDays(day, -((weekday + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

const secondsOf = (entries: readonly { durationSeconds: number }[]) =>
  entries.reduce((total, entry) => total + entry.durationSeconds, 0);

// The week's grid: a row per ticket with a cell per day, and the totals.
export function weekGrid<
  Entry extends {
    issueId: { toHexString(): string };
    date: string;
    durationSeconds: number;
  },
>(days: readonly string[], entries: readonly Entry[]) {
  const issues = new Map<string, Entry[]>();
  for (const entry of entries) {
    const issueId = entry.issueId.toHexString();
    issues.set(issueId, [...(issues.get(issueId) ?? []), entry]);
  }
  const rows = [...issues.keys()].sort().map((issueId) => {
    const own = issues.get(issueId) ?? [];
    return {
      issueId,
      totalSeconds: secondsOf(own),
      days: days.map((date) => {
        const cell = own.filter((entry) => entry.date === date);
        return { date, seconds: secondsOf(cell), entries: cell };
      }),
    };
  });
  return {
    from: days[0] as string,
    to: days.at(-1) as string,
    days: days.map((date) => ({
      date,
      seconds: secondsOf(entries.filter((entry) => entry.date === date)),
    })),
    totalSeconds: secondsOf(entries),
    rows,
  };
}
