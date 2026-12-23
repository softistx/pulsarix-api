import type { Document, ObjectId } from "mongodb";
import type { IssuesMongo } from "./issues.types";

// The issue reads of the modules that depend on issues.
type IssueReads = { db: Pick<IssuesMongo["db"], "issues"> };

// In plan order.
export function issuesOfSprint(mongo: IssueReads, sprintId: ObjectId) {
  return mongo.db.issues.findMany({
    filter: { sprintId },
    sort: { planRank: 1 },
  });
}

// In no order; an id that names no issue is left out.
export function issuesByIds(mongo: IssueReads, ids: ObjectId[]) {
  return mongo.db.issues.findMany({ filter: { _id: { $in: ids } } });
}

export function aggregateIssues<Row extends Document>(
  mongo: IssueReads,
  pipeline: Document[],
): Promise<Row[]> {
  return mongo.db.issues.raw.aggregate<Row>(pipeline).toArray();
}
