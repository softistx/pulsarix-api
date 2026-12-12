import type { PublicState } from "../../projects/public";
import { combineMapped } from "./client-state.rules";

// What a reporter reads in the thread of a request besides the messages: who
// handles it and how its state changes. Derived from the activity journal of
// the request's linked issues and from the report's own marks, never stored.

export type EventState =
  | "IN_PROGRESS"
  | "RESOLVED"
  | "DECLINED"
  | "CLOSED"
  | "REOPENED";

// A journal row as the replay reads it: one change of one linked issue.
export interface JournalRow {
  issueId: string;
  at: Date;
  changes: readonly { field: string; from: string | null; to: string | null }[];
}

// An event before its handler is looked up: `accountId` null is the
// organisation (nobody was assigned yet).
export type RawEvent =
  | { kind: "handled"; at: Date; accountId: string | null }
  | { kind: "state"; at: Date; state: EventState; reason: string | null };

// The pieces of the report the replay reads.
export interface ReplayReport {
  state: "new" | "accepted" | "declined" | "closed";
  decidedAt: Date | null;
  linkedAt: Date | null;
  closedAt: Date | null;
  resolvedByReporterAt: Date | null;
  reopenedAt: Date | null;
  // The decline reason the reporter may read, or null.
  declineReason: string | null;
}

// An acceptance writes its issue in the same act: journal rows within this
// delay after it belong to the acceptance, not to a later change.
export const SAME_ACT_MS = 2_000;

const OF_STATE: Partial<Record<PublicState, EventState>> = {
  inProgress: "IN_PROGRESS",
  resolved: "RESOLVED",
  declined: "DECLINED",
};

const changeOf = (row: JournalRow, field: string) =>
  row.changes.find((change) => change.field === field);

// The events of a request, oldest first. `stateOfStatus` maps a status id to
// the public state it shows; `rows` are the journal rows of the linked issues
// that touch an assignee or a status, oldest first.
export function replayEvents(
  report: ReplayReport,
  rows: readonly JournalRow[],
  stateOfStatus: ReadonlyMap<string, PublicState>,
): RawEvent[] {
  const events: RawEvent[] = [];
  const accepted =
    report.state !== "declined" && (report.decidedAt ?? report.linkedAt);
  if (report.state === "declined" && report.decidedAt) {
    events.push({
      kind: "state",
      at: report.decidedAt,
      state: "DECLINED",
      reason: report.declineReason,
    });
  }
  if (accepted) {
    const settledBy = accepted.getTime() + SAME_ACT_MS;
    const states = new Map<string, PublicState | null>();
    let handler: string | null = null;
    let told: { accountId: string | null } | null = null;
    let last: PublicState | null = null;
    const tell = (at: Date) => {
      if (told?.accountId === handler) return;
      told = { accountId: handler };
      events.push({ kind: "handled", at, accountId: handler });
    };
    let started = false;
    for (const row of rows) {
      const later = row.at.getTime() > settledBy;
      if (later && !started) {
        started = true;
        tell(accepted);
      }
      const assignee = changeOf(row, "assigneeId");
      if (assignee?.to) handler = assignee.to;
      const status = changeOf(row, "statusId");
      if (status?.to) {
        states.set(row.issueId, stateOfStatus.get(status.to) ?? null);
        const combined = combineMapped([...states.values()]);
        const shown = combined ? OF_STATE[combined] : undefined;
        if (later && combined !== last && shown) {
          events.push({
            kind: "state",
            at: row.at,
            state: shown,
            reason: null,
          });
        }
        last = combined;
      }
      if (later && assignee?.to) tell(row.at);
    }
    if (!started) tell(accepted);
  }
  if (report.state === "closed" && report.closedAt) {
    events.push({
      kind: "state",
      at: report.closedAt,
      state: "CLOSED",
      reason: null,
    });
  }
  if (report.resolvedByReporterAt) {
    events.push({
      kind: "state",
      at: report.resolvedByReporterAt,
      state: "RESOLVED",
      reason: null,
    });
  }
  if (report.reopenedAt) {
    events.push({
      kind: "state",
      at: report.reopenedAt,
      state: "REOPENED",
      reason: null,
    });
  }
  return events.sort((a, b) => a.at.getTime() - b.at.getTime());
}

// The member who handles the request now: the most recently assigned one of
// its linked issues that still has an assignee. `assignees` is each issue's
// current assignee; `rows` the journal rows that touch an assignee. Null when
// no linked issue has one (the organisation handles it).
export function currentHandler(
  assignees: ReadonlyMap<string, string | null>,
  rows: readonly JournalRow[],
): string | null {
  let best: { accountId: string; at: number } | null = null;
  for (const [issueId, accountId] of assignees) {
    if (!accountId) continue;
    const at = rows
      .filter(
        (row) =>
          row.issueId === issueId &&
          changeOf(row, "assigneeId")?.to === accountId,
      )
      .reduce((latest, row) => Math.max(latest, row.at.getTime()), 0);
    if (!best || at > best.at) best = { accountId, at };
  }
  return best?.accountId ?? null;
}
