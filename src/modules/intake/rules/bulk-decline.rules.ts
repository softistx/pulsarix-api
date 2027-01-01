import type { ErrorCode } from "../../../i18n/codes";
import type { ClientReportDocument } from "../models";

// Why a bulk decline refuses one report; null when it may be declined or is
// declined already.
function refusalOf(
  report: ClientReportDocument | undefined,
  archived: ReadonlySet<string>,
): ErrorCode | null {
  if (!report) return "intake.errors.not-found";
  if (report.state === "declined") return null;
  if (report.state !== "new") return "intake.errors.report-decided";
  return archived.has(report.projectId.toHexString())
    ? "issues.errors.project-archived"
    : null;
}

// Which of the ids a bulk decline refuses, and which reports it declines: a
// repeated id counts once, an already declined report is left alone.
export function refusedDeclines(
  ids: readonly string[],
  reports: readonly ClientReportDocument[],
  archived: ReadonlySet<string>,
) {
  const byId = new Map(reports.map((report) => [report.id, report]));
  const issues: { path: string; code: ErrorCode }[] = [];
  const fresh = new Map<string, ClientReportDocument>();
  ids.forEach((id, index) => {
    const report = byId.get(id.toLowerCase());
    const code = refusalOf(report, archived);
    if (code) issues.push({ path: `ids.${index}`, code });
    else if (report?.state === "new") fresh.set(report.id, report);
  });
  return { issues, fresh: [...fresh.values()] };
}
