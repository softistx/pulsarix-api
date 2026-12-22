import type { ObjectId } from "mongodb";
import type { StatusGate } from "../issues/public";
import { statusNotInWorkflow, transitionNotAllowed } from "./workflow.errors";
import { applicable, members, verdict } from "./workflow.rules";
import type { WorkflowMongo } from "./workflow.service";

// The issues module passes the transaction of its write, the project locked.
const followedBy = async (
  mongo: unknown,
  projectId: ObjectId,
  type: Parameters<StatusGate["move"]>[1]["type"],
) => {
  const workflows = await (mongo as WorkflowMongo).db.workflows.findMany({
    filter: { projectId },
  });
  return applicable(workflows, type);
};

// What the issues module asks before it writes a status.
export const workflowGate: StatusGate = {
  async entry(mongo, projectId, type) {
    const inside = members(await followedBy(mongo, projectId, type));
    return (status) =>
      !inside || inside.has(status.id)
        ? null
        : statusNotInWorkflow(status.name);
  },
  async move(mongo, { projectId, type, statusId }, target) {
    const workflow = await followedBy(mongo, projectId, type);
    const refused = verdict(workflow, statusId.toHexString(), target.id);
    if (refused === "allowed") return;
    if (refused === "status-not-in-workflow") {
      throw statusNotInWorkflow(target.name);
    }
    const from = await (mongo as WorkflowMongo).db.statuses.findById(statusId);
    throw transitionNotAllowed(from?.name ?? "", target.name);
  },
};
