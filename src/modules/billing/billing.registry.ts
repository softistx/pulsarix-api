import type { ObjectId } from "mongodb";
import type { BillingMongo } from "./services/settings.service";

// The time billing prepares, locks and frees belongs to the module that logs
// it (time-tracking depends on billing, and writes its own collections): it
// registers how.
export interface BillableEntry {
  _id: ObjectId;
  issueId: ObjectId;
  projectId: ObjectId;
  accountId: string;
  durationSeconds: number;
  rate: number | null;
}

export interface UnbilledQuery {
  projectIds: ObjectId[];
  // Days, both included.
  from: string;
  to: string;
  excludedIssueIds: ObjectId[];
  limit: number;
}

export interface BillableTime {
  unbilled(mongo: BillingMongo, query: UnbilledQuery): Promise<BillableEntry[]>;
  // Locks those still unlocked; answers how many it locked.
  lock(
    mongo: BillingMongo,
    ids: ObjectId[],
    billingId: ObjectId,
  ): Promise<number>;
  release(mongo: BillingMongo, billingId: ObjectId): Promise<void>;
}

let source: BillableTime | null = null;

// Answers how to put the one before back.
export function registerBillableTime(time: BillableTime): () => void {
  const before = source;
  source = time;
  return () => {
    if (source === time) source = before;
  };
}

export function billableTime(): BillableTime {
  if (!source) throw new Error("no module registered the billable time");
  return source;
}
