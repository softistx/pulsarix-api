import type { PublicState } from "../../projects/public";
import type { ClientReportDocument } from "../models";

export type RequestFilter = "OPEN" | "RESOLVED" | "DECLINED" | "ALL";

// Whether a request of that public state is listed under `filter`.
export const matches = (filter: RequestFilter, state: PublicState) =>
  filter === "ALL" ||
  (filter === "OPEN" && (state === "received" || state === "inProgress")) ||
  (filter === "RESOLVED" && state === "resolved") ||
  (filter === "DECLINED" && state === "declined");

// Reopening a resolved request is possible for 30 days after it was resolved.
export const REOPEN_DAYS = 30;
const DAY_MS = 86_400_000;
// When the request settled, for the 30 days of "Reopen": the reporter's own
// resolve when it stands, else the closing of its issue; null when the request
// is not resolved.
export function settledAt(
  report: ClientReportDocument,
  state: PublicState,
): Date | null {
  if (state !== "resolved") return null;
  const resolved = report.resolvedByReporterAt;
  if (resolved && (!report.reopenedAt || report.reopenedAt < resolved)) {
    return resolved;
  }
  return report.closedAt ?? report.updatedAt;
}

export const canReopenAt = (settled: Date | null, now: Date) =>
  settled !== null && now.getTime() - settled.getTime() <= REOPEN_DAYS * DAY_MS;
