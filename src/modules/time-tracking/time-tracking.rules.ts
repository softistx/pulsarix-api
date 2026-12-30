import type { FieldChange } from "../../core/shared/changes";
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
