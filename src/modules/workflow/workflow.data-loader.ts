import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import type { Role } from "../../core/access";
import { grouped } from "../../core/shared/ids";
import { withOpenChildren } from "./workflow.children";
import type { WorkflowDocument } from "./workflow.model";
import type { WorkflowMongo } from "./workflow.service";

// The workflows of projects, per request: a board asks for every issue's
// transitions and reads each project's once. `mongoOf` runs the read guard.
// The project's own (no type) comes first. `roleOf` answers the viewer's role,
// read once, for the role conditions.
export function workflowLoaders(
  mongoOf: () => Promise<WorkflowMongo>,
  roleOf: () => Promise<Role | null>,
) {
  let role: Promise<Role | null> | undefined;
  return {
    viewerRole: () => {
      role ??= roleOf();
      return role;
    },
    openChildren: new DataLoader<string, boolean>(async (ids) => {
      const open = await withOpenChildren(
        await mongoOf(),
        ids.map((id) => toObjectId(id)),
      );
      return ids.map((id) => open.has(id));
    }),
    byProject: new DataLoader<string, WorkflowDocument[]>(async (ids) => {
      const rows = await (await mongoOf()).db.workflows.findMany({
        filter: { projectId: { $in: ids.map((id) => toObjectId(id)) } },
        sort: { type: 1 },
      });
      return grouped(ids, rows, (row) => row.projectId.toHexString());
    }),
  };
}
