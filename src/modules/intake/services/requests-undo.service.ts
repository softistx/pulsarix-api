import { exhausted } from "../../../core/shared/errors";
import { retryWriteConflicts } from "../../../core/shared/locked";
import { assertProjectWritable } from "../../issues/public";
import { reportNotFound, undoUnavailable } from "../intake.errors";
import type { IntakeMongo } from "../intake.types";
import type { ClientReportDocument } from "../models";
import { canUndo } from "../rules/undo.rules";
import { linkedIssueIds } from "./linked-reports.service";
import type { LinksHost } from "./reports-links.service";

// Takes back a decline, or an acceptance made without an issue, shortly after:
// the request is new again. The reporter's e-mail waits ten minutes and reads
// the state as it is then (services/reporter-mail.service.ts), so nothing is
// sent for a decision taken back in time.
export async function undoDecision(
  mongo: IntakeMongo,
  host: LinksHost,
  id: string,
  projectId: string,
): Promise<ClientReportDocument> {
  const report = await host.byId(id, projectId);
  await assertProjectWritable(mongo, report.projectId);
  if (report.state === "new") return report;
  await retryWriteConflicts(
    () =>
      mongo.transaction(async (tx) => {
        const current = await tx.db.clientReports.findById(report._id);
        if (!current) throw reportNotFound();
        const issues = await linkedIssueIds(tx, [current]);
        const linked = Boolean(issues.get(current.id)?.length);
        if (!canUndo(current, linked, new Date())) throw undoUnavailable();
        await tx.db.clientReports.update(current._id, {
          state: "new",
          decidedBy: null,
          decidedAt: null,
          declineReason: null,
          declineReasonPublic: false,
        });
      }),
    exhausted,
  );
  return host.told(await host.reload(id));
}
