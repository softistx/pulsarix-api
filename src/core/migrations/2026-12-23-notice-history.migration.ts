import { defineMigration } from "@softistx/mongo/migrations";
import type { Collection, Document, ObjectId } from "mongodb";
import { env } from "../../config/env";

// The notification rows written before the notice centre are copied into it as
// history, in the core database: same id, same dates, read or not as they were.
// Nothing is delivered and nothing is deleted. Each row is then marked handed
// over, so the sweep never sends it. Idempotent, hence outside a transaction: a
// run that stopped halfway resumes. Frozen once merged: the names below are
// those of the day.
const BATCH = 500;

// A notification row as stored that day.
interface Row {
  _id: ObjectId;
  recipientId: string;
  kind: string;
  projectId: ObjectId;
  issueId: ObjectId;
  issueKey: string;
  issueTitle: string;
  actorId: string;
  commentId?: ObjectId | null;
  activityId?: ObjectId | null;
  readAt?: Date | null;
  createdAt: Date;
  handedAt?: Date | null;
  claimedAt?: Date | null;
}

// The organisation of a database, from its name (prefix, then the id).
const organisationOf = (databaseName: string) => databaseName.slice(-24);

function noticeOf(iss: string, row: Row) {
  return {
    iss,
    sub: row.recipientId,
    type: row.kind,
    ref: String(row._id),
    data: {
      projectId: String(row.projectId),
      issueId: String(row.issueId),
      issueKey: row.issueKey,
      issueTitle: row.issueTitle,
      actorId: row.actorId,
      commentId: row.commentId ? String(row.commentId) : null,
      activityId: row.activityId ? String(row.activityId) : null,
    },
    inApp: true,
    readAt: row.readAt ?? null,
    createdAt: row.createdAt,
    seq: row._id,
  };
}

async function copy(
  rows: Collection<Row>,
  notices: Collection<Document & { _id: string }>,
  iss: string,
  batch: Row[],
) {
  await notices.bulkWrite(
    batch.map((row) => ({
      updateOne: {
        filter: { _id: String(row._id) },
        update: { $setOnInsert: noticeOf(iss, row) },
        upsert: true,
      },
    })),
  );
  await rows.bulkWrite(
    batch.map((row) => ({
      updateOne: {
        filter: { _id: row._id },
        update: { $set: { handedAt: row.createdAt, claimedAt: null } },
      },
    })),
    { bypassDocumentValidation: true },
  );
}

export const noticeHistory = defineMigration({
  id: "2026-12-23-notice-history",
  transaction: false,
  async up({ db }) {
    const rows = db.collection<Row>("notifications");
    const notices = db.client
      .db(env.MONGO_CORE_DATABASE)
      .collection<Document & { _id: string }>("notifyNotices");
    const iss = organisationOf(db.databaseName);
    let batch: Row[] = [];
    for await (const row of rows.find({ handedAt: { $exists: false } })) {
      batch.push(row);
      if (batch.length < BATCH) continue;
      await copy(rows, notices, iss, batch);
      batch = [];
    }
    if (batch.length > 0) await copy(rows, notices, iss, batch);
  },
});
