import type { PublicState } from "../../projects/public";
import type { ClientReportDocument } from "../models";
import type { PublicHandler } from "../services/handler.service";
import type { RequestSummary } from "../services/requests-read.service";
import { declineReasonShown, excerptOf } from "./reports.utils";

export const summaryOf = (
  report: ClientReportDocument,
  publicState: PublicState,
  unread: number,
  handler: PublicHandler,
): RequestSummary => ({
  id: report.id,
  title: report.title,
  publicState,
  impact: report.impact ?? null,
  type: report.type ?? null,
  createdAt: report.createdAt.toISOString(),
  declineReason: declineReasonShown(report),
  excerpt: excerptOf(report.description),
  unread,
  handler,
});

// The address of a file's thumbnail under `path`; null when it has none.
export const thumbnailUrl = (
  path: string,
  file: { id: string; thumbnail: boolean },
) => (file.thumbnail ? `${path}/${file.id}` : null);
