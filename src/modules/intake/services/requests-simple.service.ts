import { toObjectId } from "@softistx/mongo";
import { exhausted } from "../../../core/shared/errors";
import { retryWriteConflicts } from "../../../core/shared/locked";
import { assertProjectWritable } from "../../issues/public";
import {
  notSimpleRequest,
  reportDecided,
  reportNotFound,
  requestHasIssues,
} from "../intake.errors";
import type { IntakeMongo } from "../intake.types";
import type { ClientReportDocument, ReportState } from "../models";
import { linkedIssueIds } from "./linked-reports.service";
import type { LinksHost } from "./reports-links.service";

// The requests of a `request` form (plan §22.2): the team accepts them and
// marks them done without ever making an issue.
export class SimpleRequests {
  constructor(
    private readonly mongo: IntakeMongo,
    private readonly viewerId: string,
    private readonly host: LinksHost,
  ) {}

  // new -> accepted.
  accept(id: string, projectId: string): Promise<ClientReportDocument> {
    return this.move(id, projectId, ["new"], "accepted");
  }

  // new or accepted -> closed: the 90 days of the retention start.
  complete(id: string, projectId: string): Promise<ClientReportDocument> {
    return this.move(id, projectId, ["new", "accepted"], "closed");
  }

  private async move(
    id: string,
    projectId: string,
    from: readonly ReportState[],
    to: "accepted" | "closed",
  ): Promise<ClientReportDocument> {
    const report = await this.host.byId(id, projectId);
    await assertProjectWritable(this.mongo, report.projectId);
    if (!from.includes(report.state)) throw reportDecided();
    await this.assertSimple(report);
    await this.write(report, from, to);
    await this.host.release(report, "an accepted request");
    return this.host.told(await this.host.reload(id));
  }

  // The form's processing as it is now.
  private async assertSimple(report: ClientReportDocument) {
    const form = report.form
      ? await this.mongo.db.forms.findById(toObjectId(report.form.formId))
      : null;
    if (form?.processing !== "request") throw notSimpleRequest();
  }

  // In one transaction, so that a link or a decision made meanwhile conflicts
  // on the report and is read on the retry.
  private async write(
    report: ClientReportDocument,
    from: readonly ReportState[],
    to: "accepted" | "closed",
  ) {
    await retryWriteConflicts(
      () =>
        this.mongo.transaction(async (tx) => {
          const current = await tx.db.clientReports.findById(report._id);
          if (!current) throw reportNotFound();
          if (!from.includes(current.state)) throw reportDecided();
          const issues = await linkedIssueIds(tx, [current]);
          if (issues.get(current.id)?.length) throw requestHasIssues();
          const now = new Date();
          await tx.db.clientReports.update(current._id, {
            state: to,
            ...(current.state === "new" && {
              decidedBy: this.viewerId,
              decidedAt: now,
            }),
            ...(to === "closed" && { closedAt: now }),
          });
        }),
      exhausted,
    );
  }
}
