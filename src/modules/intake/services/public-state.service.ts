import type { ObjectId } from "mongodb";
import type { ModuleMongo } from "../../../config/db";
import { type PublicState, publicStateOfStatus } from "../../projects/public";
import type { ClientReportDocument } from "../models";
import { combineMapped, derivePublicState } from "../rules/client-state.rules";
import { linkedIssueIds } from "./linked-reports.service";

type StateMongo = ModuleMongo<"intake">;

// The public state of each issue's status, keyed by the issue's hex id (an
// unknown issue or status maps to null). One read of the issues, one of the
// statuses.
export async function mappedStatesOf(
  mongo: StateMongo,
  issueIds: readonly ObjectId[],
): Promise<Map<string, PublicState | null>> {
  const mapped = new Map<string, PublicState | null>();
  if (issueIds.length === 0) return mapped;
  const issues = await mongo.db.issues.findMany({
    filter: { _id: { $in: [...issueIds] } },
    limit: issueIds.length,
  });
  const statusIds = [...new Set(issues.map((i) => i.statusId.toHexString()))];
  const statuses = await mongo.db.statuses.findMany({
    filter: { _id: { $in: issues.map((issue) => issue.statusId) } },
    limit: statusIds.length,
  });
  const ofStatus = new Map(
    statuses.map((status) => [status.id, publicStateOfStatus(status)]),
  );
  for (const issue of issues) {
    mapped.set(issue.id, ofStatus.get(issue.statusId.toHexString()) ?? null);
  }
  return mapped;
}

// What a report's linked issues say together (`combineMapped`), null when it
// has none left to read.
export async function mappedStateOf(
  mongo: StateMongo,
  report: Pick<ClientReportDocument, "_id" | "id" | "issueId">,
): Promise<PublicState | null> {
  const ids = (await linkedIssueIds(mongo, [report])).get(report.id) ?? [];
  const mapped = await mappedStatesOf(mongo, ids);
  return combineMapped(ids.map((id) => mapped.get(id.toHexString()) ?? null));
}

export async function publicStateOf(
  mongo: StateMongo,
  report: ClientReportDocument,
): Promise<PublicState> {
  return derivePublicState(report, await mappedStateOf(mongo, report));
}
