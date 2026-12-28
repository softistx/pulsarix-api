import { SYSTEM_ACTOR } from "../../../core/shared/actors";
import {
  type AfterCommit,
  runAfterCommit,
} from "../../../core/shared/after-commit";
import { exhausted } from "../../../core/shared/errors";
import { retryWriteConflicts } from "../../../core/shared/locked";
import { assertOrganisationWritable } from "../../../core/tenancy/suspension";
import { journalOnIssue } from "../../activity/public";
import { reopenExpired, requestDeclined } from "../intake.errors";
import { announceChanged, announceRequests, requestsOf } from "../intake.live";
import type { ClientReportDocument } from "../models";
import { derivePublicState } from "../rules/client-state.rules";
import { canReopenAt, settledAt } from "../rules/requests.rules";
import { eachLinkedIssue } from "./linked-reports.service";
import { markIssue } from "./markers.service";
import { mappedStateOf } from "./public-state.service";
import { type RequestSummary, summaryOfOwned } from "./requests-read.service";
import type { Scope } from "./requests-session.service";
import type { IntakeMongo, PublicIntake } from "./submit.service";
import { ownedReport } from "./thread.service";
import { refreshLinkedIssuesWaiting } from "./waiting.service";

// "Mark as resolved" and "Reopen": the reporter settles their request.

type ReportPatch = Parameters<IntakeMongo["db"]["clientReports"]["update"]>[1];

// Resolve or reopen, in one transaction: the report's marks, the issue's
// marker, and the journal entry that tells its watchers and assignee. The
// issue's status never moves.
async function settle(
  intake: PublicIntake,
  session: Scope,
  report: ClientReportDocument,
  verb: "clientResolved" | "clientReopened",
  patch: ReportPatch,
): Promise<void> {
  let later: AfterCommit[] = [];
  await retryWriteConflicts(
    () =>
      session.mongo.transaction(async (tx) => {
        later = [];
        await tx.db.clientReports.update(report._id, patch);
        // Every issue the request is linked to is told (A24).
        await eachLinkedIssue(tx, report, async (issue) => {
          await markIssue(
            tx,
            issue._id,
            verb === "clientResolved" ? "resolved" : "reopened",
          );
          later.push(
            await journalOnIssue(tx, {
              issue,
              organisationId: session.organisationId,
              actorId: SYSTEM_ACTOR,
              verb,
              comment: null,
            }),
          );
        });
        await refreshLinkedIssuesWaiting(tx, report);
        return undefined;
      }),
    exhausted,
  );
  later.push(
    announceChanged(session.organisationId, [report], () => intake.now()),
    announceRequests(
      requestsOf(session.organisationId, [report], "state"),
      () => intake.now(),
    ),
  );
  await runAfterCommit(later);
}

async function settleLimit(intake: PublicIntake, session: Scope) {
  await intake.limit((l) => l.intakeReporterSettle, {
    keyId: session.key.id,
    reporterKey: session.reporter.reporterKey,
  });
}

// "Mark as resolved": the request closes for the reporter and the team is told
// (the issue's status does not move). Already resolved: nothing changes.
export async function resolveRequest(
  intake: PublicIntake,
  session: Scope,
  id: string,
): Promise<RequestSummary> {
  const report = await ownedReport(session.mongo, session.reporter, id);
  return resolveReport(intake, session, report);
}

export async function resolveReport(
  intake: PublicIntake,
  session: Scope,
  report: ClientReportDocument,
): Promise<RequestSummary> {
  await assertOrganisationWritable(intake.deps.core, session.organisationId);
  if (report.state === "declined") throw requestDeclined();
  const mapped = await mappedStateOf(session.mongo, report);
  if (derivePublicState(report, mapped) !== "resolved") {
    await settleLimit(intake, session);
    await settle(intake, session, report, "clientResolved", {
      resolvedByReporterAt: intake.now(),
      clientWaiting: false,
    });
  }
  return summaryOfOwned(session, report._id);
}

// "Reopen": a resolved request goes back to In progress, within 30 days of its
// settling; the team is told, the issue's status does not move. A request that
// is not resolved stays as it is.
export async function reopenRequest(
  intake: PublicIntake,
  session: Scope,
  id: string,
): Promise<RequestSummary> {
  const report = await ownedReport(session.mongo, session.reporter, id);
  return reopenReport(intake, session, report);
}

export async function reopenReport(
  intake: PublicIntake,
  session: Scope,
  report: ClientReportDocument,
): Promise<RequestSummary> {
  await assertOrganisationWritable(intake.deps.core, session.organisationId);
  if (report.state === "declined") throw requestDeclined();
  const mapped = await mappedStateOf(session.mongo, report);
  const state = derivePublicState(report, mapped);
  if (state === "resolved") {
    if (!canReopenAt(settledAt(report, state), intake.now())) {
      throw reopenExpired();
    }
    await settleLimit(intake, session);
    await settle(intake, session, report, "clientReopened", {
      reopenedAt: intake.now(),
      reopenedFrom: mapped,
      // A report the issue closed is live again: its 90 days start over.
      ...(report.state === "closed" && { state: "accepted", closedAt: null }),
    });
  }
  return summaryOfOwned(session, report._id);
}
