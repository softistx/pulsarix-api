import type { ClientReportDocument } from "../models";

// How long a decision may be taken back: under the ten minutes the reporter's
// e-mail waits.
export const UNDO_MINUTES = 5;

type Decided = Pick<
  ClientReportDocument,
  "state" | "decidedAt" | "mailedState" | "resolvedByReporterAt"
>;

// A declined request, or one accepted without an issue, decided less than
// `UNDO_MINUTES` ago, whose reporter was not mailed about it and has not
// resolved it.
export function canUndo(report: Decided, linked: boolean, now: Date): boolean {
  const simple = report.state === "accepted" && !linked;
  if (report.state !== "declined" && !simple) return false;
  if (!report.decidedAt || report.resolvedByReporterAt) return false;
  if (report.mailedState && report.mailedState !== "received") return false;
  return now.getTime() - report.decidedAt.getTime() < UNDO_MINUTES * 60_000;
}
