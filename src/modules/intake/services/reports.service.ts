import { runAfterCommit } from "../../../core/shared/after-commit";
import { invalid } from "../../../core/shared/errors";
import { assertInProject, idOrInvalid } from "../../../core/shared/ids";
import type { IssuesService } from "../../issues/public";
import { reportNotFound, reportWrongProject } from "../intake.errors";
import { announceChanged, announceRequests, requestsOf } from "../intake.live";
import type { IntakeMongo } from "../intake.types";
import type { ClientReportDocument } from "../models";
import { prefillOf } from "../rules/prefill.rules";
import { releaseFiles } from "./files-team.service";
import { scheduleReporterMails } from "./notify.service";
import { type ClaimExtra, claimReport } from "./report-claim.service";
import {
  type LinksHost,
  type NewIssueInput,
  ReportLinks,
} from "./reports-links.service";
import { declineMany } from "./requests-bulk.service";
import { SimpleRequests } from "./requests-simple.service";
import { undoDecision } from "./requests-undo.service";

export const MAX_PAGE = 100;

// The inbox: the client reports of the organisation, for those who triage.
// `issues` makes the issue an acceptance asks for, as the viewer.
export class ReportsService {
  private readonly links: ReportLinks;
  private readonly simple: SimpleRequests;
  private readonly host: LinksHost;

  constructor(
    private readonly mongo: IntakeMongo,
    private readonly issues: IssuesService,
    private readonly viewerId: string,
    private readonly options: {
      // Injected by a spec; the files retention job retries a failed release.
      release?: typeof releaseFiles;
      log?: (message: string, error: unknown) => void;
      // The organisation, for the live event the reporter's stream hears.
      organisationId?: string;
    } = {},
  ) {
    const host: LinksHost = {
      byId: (id, projectId) => this.byId(id, projectId),
      reload: (id) => this.reload(id),
      told: (report) => this.told(report),
      release: (report, what) => this.release(report, what),
    };
    this.links = new ReportLinks(mongo, issues, viewerId, host);
    this.simple = new SimpleRequests(mongo, viewerId, host);
    this.host = host;
  }

  // The reporter's stream hears that their request was decided.
  private async told(
    report: ClientReportDocument,
  ): Promise<ClientReportDocument> {
    await runAfterCommit([
      announceChanged(this.options.organisationId ?? "", [report]),
      announceRequests(
        requestsOf(this.options.organisationId ?? "", [report], "state"),
      ),
      // A decline, an acceptance or a link may change the public state: the
      // reporter's e-mail follows (services/notify.service.ts).
      scheduleReporterMails(this.options.organisationId ?? "", [report]),
    ]);
    return report;
  }

  // The report of a write, which must be in `projectId`.
  private async byId(
    id: string,
    projectId: string,
  ): Promise<ClientReportDocument> {
    const found = await this.reload(id);
    assertInProject(found.projectId, projectId, reportWrongProject);
    return found;
  }

  // The report as it stands now, in any project: the re-read of a report the
  // write already checked (or claimed) in its project.
  private async reload(id: string): Promise<ClientReportDocument> {
    const found = await this.mongo.db.clientReports.findById(
      idOrInvalid(id, "id"),
    );
    if (!found) throw reportNotFound();
    return found;
  }

  private claim(
    report: ClientReportDocument,
    state: "accepted" | "declined",
    extra: ClaimExtra = {},
  ) {
    return claimReport(this.mongo, this.viewerId, report, state, extra);
  }

  // Accepts a new report: an issue in the project's Triage status (the default
  // status if the project has none left) carrying the report's id, and the
  // report pointing back at it. If the issue cannot be made, the report is
  // new again.
  async accept(id: string, projectId: string): Promise<ClientReportDocument> {
    return this.told(await this.acceptReport(id, projectId));
  }

  private async acceptReport(
    id: string,
    projectId: string,
  ): Promise<ClientReportDocument> {
    const report = await this.byId(id, projectId);
    const claimed = await this.claim(report, "accepted");
    let created = false;
    try {
      const triage = await this.mongo.db.statuses.findFirst({
        projectId: report.projectId,
        category: "triage",
      });
      await this.issues.create({
        projectId: report.projectId.toHexString(),
        title: report.title,
        description: report.description,
        statusId: triage?.id ?? null,
        clientReportId: report._id,
        ...prefillOf(report),
      });
      created = true;
      // The files go to the issue in place (services/files-team.service.ts). The report
      // is accepted whatever happens here: a release that fails is retried by
      // the files retention job (`releaseStranded`), not by the triager.
      await this.release(report, "an accepted report");
      // `issueId` was set in the issue's own transaction (services/closing.service.ts).
      return await this.reload(claimed._id.toHexString());
    } catch (error) {
      // Only a failed creation puts the report back to new.
      if (!created) {
        await this.mongo.db.clientReports
          .update(claimed._id, {
            state: "new",
            decidedBy: null,
            decidedAt: null,
          })
          .catch(() => undefined);
      }
      throw error;
    }
  }

  async decline(
    id: string,
    reason: string,
    projectId: string,
  ): Promise<ClientReportDocument> {
    return this.told(await this.declineReport(id, reason, projectId));
  }

  private async declineReport(
    id: string,
    reason: string,
    projectId: string,
  ): Promise<ClientReportDocument> {
    const text = reason.trim();
    if (!text) {
      throw invalid([{ path: "reason", code: "validation.errors.required" }]);
    }
    // The reason is shown to the reporter (plan §19); the dialog says so.
    return this.claim(await this.byId(id, projectId), "declined", {
      declineReason: text,
      declineReasonPublic: true,
    });
  }

  // The links between a request and the issues of the team
  // (services/reports-links.service.ts).
  createIssues(id: string, issues: NewIssueInput[], projectId: string) {
    return this.links.createIssues(id, issues, projectId);
  }

  link(id: string, issueId: string, projectId: string) {
    return this.links.link(id, issueId, projectId);
  }

  unlink(id: string, issueId: string, projectId: string) {
    return this.links.unlink(id, issueId, projectId);
  }

  // A `request` form's requests, handled without an issue
  // (services/requests-simple.service.ts).
  acceptWithoutIssue(id: string, projectId: string) {
    return this.simple.accept(id, projectId);
  }

  complete(id: string, projectId: string) {
    return this.simple.complete(id, projectId);
  }

  // A decision taken back, and several declines at once
  // (services/requests-undo.service.ts, requests-bulk.service.ts).
  undo(id: string, projectId: string) {
    return undoDecision(this.mongo, this.host, id, projectId);
  }

  declineMany(args: { ids: string[]; reason: string }) {
    return declineMany(this.mongo, this.viewerId, this.host, args);
  }

  // The report's files go to its issue; a release that fails is logged, never
  // thrown (the files retention job retries it).
  private async release(report: ClientReportDocument, what: string) {
    await (this.options.release ?? releaseFiles)(this.mongo, report._id).catch(
      (error) =>
        (this.options.log ?? ((m, e) => console.warn(m, e)))(
          `intake: releasing the files of ${what} failed`,
          error,
        ),
    );
  }
}
