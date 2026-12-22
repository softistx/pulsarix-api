import type { StatusRemoval } from "../projects/public";
import type { WorkflowMongo } from "./workflow.service";

// A deleted status leaves the workflows of its project, in the deleting
// transaction. A type's workflow left without a status goes with it.
export const dropStatus: StatusRemoval = async (mongo, projectId, statusId) => {
  const { db } = mongo as unknown as WorkflowMongo;
  const found = await db.workflows.findMany({ filter: { projectId } });
  for (const workflow of found) {
    const statusIds = workflow.statusIds.filter(
      (id) => id.toHexString() !== statusId,
    );
    const transitions = workflow.transitions.filter(
      (t) => t.to.toHexString() !== statusId && `${t.from}` !== statusId,
    );
    if (workflow.type && statusIds.length === 0) {
      await db.workflows.hardDelete(workflow._id);
    } else if (
      statusIds.length !== workflow.statusIds.length ||
      transitions.length !== workflow.transitions.length
    ) {
      await db.workflows.update(workflow._id, { statusIds, transitions });
    }
  }
};
