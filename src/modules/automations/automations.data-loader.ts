import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import type { ObjectId } from "mongodb";
import { grouped } from "../../core/shared/ids";
import type {
  AutomationRuleDocument,
  AutomationRunDocument,
} from "./automations.model";
import type { AutomationsMongo } from "./automations.validation";

// Every rule of each project asked, per request, oldest first, and the newest
// finished run of each rule (not cached: a mutation can change the runs before
// its payload reads the field). `mongoOf` runs the read guard, once per batch.
export function automationsLoaders(mongoOf: () => Promise<AutomationsMongo>) {
  return {
    byProject: new DataLoader<string, AutomationRuleDocument[]>(async (ids) => {
      const rows = await (await mongoOf()).db.automationRules.findMany({
        filter: { projectId: { $in: ids.map((id) => toObjectId(id)) } },
        sort: { _id: 1 },
      });
      return grouped(ids, rows, (row) => row.projectId.toHexString());
    }),
    lastRun: new DataLoader<string, AutomationRunDocument | null>(
      async (ids) => {
        const mongo = await mongoOf();
        const newest = (await mongo.db.automationRuns.raw
          .aggregate([
            {
              $match: {
                ruleId: { $in: ids.map((id) => toObjectId(id)) },
                outcome: { $ne: null },
              },
            },
            { $sort: { ruleId: 1, _id: -1 } },
            { $group: { _id: "$ruleId", runId: { $first: "$_id" } } },
          ])
          .toArray()) as unknown as { runId: ObjectId }[];
        const runs = await mongo.db.automationRuns.findMany({
          filter: { _id: { $in: newest.map((row) => row.runId) } },
        });
        const byRule = new Map(
          runs.map((run) => [run.ruleId.toHexString(), run]),
        );
        return ids.map((id) => byRule.get(id) ?? null);
      },
      { cache: false },
    ),
  };
}
