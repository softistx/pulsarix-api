import type { ObjectId } from "mongodb";
import { aggregateIssues } from "../issues/public";
import { progressPipeline } from "./sprints.query";
import type { SprintsMongo } from "./sprints.types";

export interface RunningSprint {
  id: string;
  name: string;
  endDate: Date | null;
  issues: number;
  issuesDone: number;
}

// The active sprint of each of those projects (at most one each) with its
// tickets done and in all, by project id: two reads whatever their number.
export async function runningSprints(
  mongo: SprintsMongo,
  projectIds: readonly ObjectId[],
): Promise<Map<string, RunningSprint>> {
  const found = await mongo.db.sprints.findMany({
    filter: { projectId: { $in: [...projectIds] }, state: "active" } as never,
  });
  const rows = await aggregateIssues<{
    _id: ObjectId;
    issues: number;
    issuesDone: number;
  }>(mongo, progressPipeline(found.map((sprint) => sprint._id)));
  const done = new Map(rows.map((row) => [row._id.toHexString(), row]));
  return new Map(
    found.map((sprint) => [
      sprint.projectId.toHexString(),
      {
        id: sprint.id,
        name: sprint.name,
        endDate: sprint.endDate,
        issues: done.get(sprint.id)?.issues ?? 0,
        issuesDone: done.get(sprint.id)?.issuesDone ?? 0,
      },
    ]),
  );
}
