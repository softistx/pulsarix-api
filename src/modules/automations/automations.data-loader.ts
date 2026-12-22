import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import { grouped } from "../../core/shared/ids";
import type { AutomationRuleDocument } from "./automations.model";
import type { AutomationsMongo } from "./automations.validation";

// Every rule of each project asked, per request, oldest first. `mongoOf` runs
// the read guard, once per batch.
export function automationsLoaders(mongoOf: () => Promise<AutomationsMongo>) {
  return {
    byProject: new DataLoader<string, AutomationRuleDocument[]>(async (ids) => {
      const rows = await (await mongoOf()).db.automationRules.findMany({
        filter: { projectId: { $in: ids.map((id) => toObjectId(id)) } },
        sort: { _id: 1 },
      });
      return grouped(ids, rows, (row) => row.projectId.toHexString());
    }),
  };
}
