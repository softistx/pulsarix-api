import type { ObjectId } from "mongodb";
import type { ModuleMongo } from "../../../config/db";
import { runAfterCommit } from "../../../core/shared/after-commit";
import { exhausted } from "../../../core/shared/errors";
import { retryWriteConflicts } from "../../../core/shared/locked";
import {
  recordNewRequest,
  requestRecipients,
} from "../../notifications/public";
import type { IntakeMongo } from "../intake.types";
import type { ClientReportDocument } from "../models";
import type { newReportFields } from "../utils/reports.utils";

type NoticedMongo = IntakeMongo & ModuleMongo<"notifications">;

export interface NewReport {
  organisationId: string;
  project: {
    _id: ObjectId;
    name: string;
    leadId: string | null;
  };
  fields: ReturnType<typeof newReportFields>;
}

// Stores a new report and, in the same transaction, the notifications of who
// triages its project; they are handed over once it is committed.
export async function storeReport(
  mongo: IntakeMongo,
  { organisationId, project, fields }: NewReport,
): Promise<ClientReportDocument> {
  const recipientIds = await requestRecipients(organisationId, project.leadId);
  const stored = await retryWriteConflicts(
    () =>
      (mongo as NoticedMongo).transaction(async (raw) => {
        const tx = raw as unknown as NoticedMongo;
        const report = await tx.db.clientReports.create(fields);
        const announce = await recordNewRequest(tx, {
          organisationId,
          recipientIds,
          report,
          project,
        });
        return { report, announce };
      }),
    exhausted,
  );
  if (stored.announce) await runAfterCommit([stored.announce]);
  return stored.report;
}
