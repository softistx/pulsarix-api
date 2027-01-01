import { ObjectId } from "mongodb";
import { exhausted, invalid } from "../../../core/shared/errors";
import { retryWriteConflicts } from "../../../core/shared/locked";
import type { IntakeMongo } from "../intake.types";
import { refusedDeclines } from "../rules/bulk-decline.rules";
import { claimReport } from "./report-claim.service";
import type { LinksHost } from "./reports-links.service";

export const MAX_BULK = 100;

// Declines several new requests with one reason, all or nothing: every refused
// id is reported on `ids.<i>` and nothing is written. Already declined ones are
// left as they are; answers the ids declined now.
export async function declineMany(
  mongo: IntakeMongo,
  viewerId: string,
  host: LinksHost,
  args: { ids: string[]; reason: string },
): Promise<string[]> {
  const text = args.reason.trim();
  if (!text) {
    throw invalid([{ path: "reason", code: "validation.errors.required" }]);
  }
  if (args.ids.length === 0 || args.ids.length > MAX_BULK) {
    throw invalid([{ path: "ids", code: "validation.errors.out-of-range" }]);
  }
  let declined: string[] = [];
  await retryWriteConflicts(
    () =>
      mongo.transaction(async (tx) => {
        const known = args.ids.filter((id) => /^[0-9a-f]{24}$/i.test(id));
        const reports = await tx.db.clientReports.findMany({
          filter: {
            _id: { $in: known.map((id) => new ObjectId(id)) },
            erasedAt: null,
          } as never,
        });
        const archived = await tx.db.projects.findMany({
          filter: {
            _id: { $in: reports.map((r) => r.projectId) },
            archivedAt: { $ne: null },
          } as never,
        });
        const { issues, fresh } = refusedDeclines(
          args.ids,
          reports,
          new Set(archived.map((p) => p.id)),
        );
        if (issues.length > 0) throw invalid(issues);
        for (const report of fresh) {
          await claimReport(tx, viewerId, report, "declined", {
            declineReason: text,
            declineReasonPublic: true,
          });
        }
        declined = fresh.map((report) => report.id);
      }),
    exhausted,
  );
  for (const id of declined) await host.told(await host.reload(id));
  return declined;
}
