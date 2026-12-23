import type { ObjectId } from "mongodb";
import { SYSTEM_ACTOR } from "../../../core/shared/actors";
import type { AfterCommit } from "../../../core/shared/after-commit";
import { TITLE_CLIP } from "../notifications.utils";
import type { NotificationsMongo } from "./notices.service";
import { publisher } from "./record.service";

export interface NewRequestNotice {
  organisationId: string;
  // Who is told (`requestRecipients`).
  recipientIds: readonly string[];
  // Never the reporter: what they asked, and of which project.
  report: { _id: ObjectId; title: string };
  project: { _id: ObjectId; name: string };
}

// Writes the notifications of a new request inside the transaction that stores
// it (`tx`), and answers the work for after the commit (`publisher`).
export async function recordNewRequest(
  tx: NotificationsMongo,
  notice: NewRequestNotice,
): Promise<AfterCommit | undefined> {
  const { organisationId, recipientIds, report, project } = notice;
  if (recipientIds.length === 0) return undefined;
  const created = await tx.db.notifications.createMany(
    recipientIds.map((recipientId) => ({
      recipientId,
      kind: "newRequest" as const,
      dedupeKey: `report:${report._id.toHexString()}`,
      activityId: null,
      projectId: project._id,
      reportId: report._id,
      reportTitle: report.title.slice(0, TITLE_CLIP),
      projectName: project.name,
      actorId: SYSTEM_ACTOR,
    })),
  );
  return publisher(created, organisationId);
}
