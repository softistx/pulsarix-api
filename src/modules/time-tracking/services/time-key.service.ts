import { ConflictError } from "@softistx/mongo";
import type { TimeEntryDocument } from "../time-tracking.model";
import type { TimeTrackingMongo } from "./time-tracking.service";

// Writes an entry once per idempotency key of its sender, in the organisation's
// database: a key already used answers the entry written with it. Two sends at
// once both try to write; the unique index refuses the second, whose
// transaction is aborted, so the winner's entry is read outside it.
export async function onceByKey(
  mongo: TimeTrackingMongo,
  senderId: string,
  key: string | null | undefined,
  write: () => Promise<TimeEntryDocument>,
): Promise<TimeEntryDocument> {
  if (!key) return write();
  const written = async () => {
    const [entry] = await mongo.db.timeEntries.findMany({
      filter: { loggedBy: senderId, idempotencyKey: key },
      limit: 1,
    });
    return entry;
  };
  const found = await written();
  if (found) return found;
  try {
    return await write();
  } catch (error) {
    if (!(error instanceof ConflictError)) throw error;
    const winner = await written();
    if (!winner) throw error;
    return winner;
  }
}
