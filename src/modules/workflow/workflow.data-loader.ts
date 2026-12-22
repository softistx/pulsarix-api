import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import { grouped } from "../../core/shared/ids";
import type { WorkflowDocument } from "./workflow.model";
import type { WorkflowMongo } from "./workflow.service";

// The workflows of projects, per request: a board asks for every issue's
// transitions and reads each project's once. `mongoOf` runs the read guard.
// The project's own (no type) comes first.
export function workflowLoaders(mongoOf: () => Promise<WorkflowMongo>) {
  return {
    byProject: new DataLoader<string, WorkflowDocument[]>(async (ids) => {
      const rows = await (await mongoOf()).db.workflows.findMany({
        filter: { projectId: { $in: ids.map((id) => toObjectId(id)) } },
        sort: { type: 1 },
      });
      return grouped(ids, rows, (row) => row.projectId.toHexString());
    }),
  };
}
