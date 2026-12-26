import type { PublicState } from "../../projects/public";
import type { ClientReportDocument } from "../models";

// What a request's linked issues say together (plan §20.4), from the public
// state each issue's status maps to (a cancelled one maps to declined). Null
// when no issue could be read:
//  - in progress when any maps to in progress;
//  - resolved when every one maps to resolved or declined and at least one to
//    resolved;
//  - declined when all map to declined;
//  - otherwise received.
export function combineMapped(
  states: readonly (PublicState | null)[],
): PublicState | null {
  const known = states.filter((state): state is PublicState => state !== null);
  if (known.length === 0) return null;
  if (known.includes("inProgress")) return "inProgress";
  const open = known.some(
    (state) => state !== "resolved" && state !== "declined",
  );
  if (open) return "received";
  return known.includes("resolved") ? "resolved" : "declined";
}

// Whether a request still waits on the team: not resolved, not declined.
export const isWaitingState = (state: PublicState): boolean =>
  state !== "resolved" && state !== "declined";

// The pieces of a report its public state is read from (plan §19, "Public
// states"). Reports stored before widget v3 lack the reporter's marks.
type Derivable = Pick<ClientReportDocument, "state"> &
  Partial<Pick<ClientReportDocument, "issueId">> &
  Partial<
    Pick<
      ClientReportDocument,
      "resolvedByReporterAt" | "reopenedAt" | "reopenedFrom"
    >
  >;

// A report's public state, in order. `mapped` is the public state of the
// report's linked issues together (`combineMapped`, A24), null when it has no
// issue:
//  1. declined when the report was declined, or all its issues are declined;
//  2. resolved when the reporter resolved it and has not reopened since, or
//     when the team closed it without any issue (a simple request);
//  3. in progress after a reopen, until the issues' mapped state next changes
//     (it is no longer the one they had at the reopen);
//  4. otherwise the issues' mapped state; without an issue, in progress once
//     accepted and received before that.
export function derivePublicState(
  report: Derivable,
  mapped: PublicState | null,
): PublicState {
  if (report.state === "declined" || mapped === "declined") return "declined";
  const resolved = report.resolvedByReporterAt ?? null;
  const reopened = report.reopenedAt ?? null;
  if (resolved && (!reopened || reopened < resolved)) return "resolved";
  const alone = mapped === null && !report.issueId;
  if (alone && report.state === "closed") return "resolved";
  if (reopened && (report.reopenedFrom ?? null) === mapped) {
    return "inProgress";
  }
  // An issue that was set but is gone: the request was settled with it.
  if (mapped === null && report.issueId) return "resolved";
  if (alone && report.state === "accepted") return "inProgress";
  return mapped ?? "received";
}
