import type { ObjectId } from "mongodb";
import { localeOfRequest } from "../../i18n/locale";
import type { Mover, MovingIssue, StatusGate } from "../issues/public";
import { withOpenChildren } from "./workflow.children";
import { failedConditions } from "./workflow.conditions.rules";
import {
  conditionFailed,
  conditionPhrase,
  statusNotInWorkflow,
  transitionNotAllowed,
} from "./workflow.errors";
import type { ConditionDocument } from "./workflow.model";
import { applicable, governing, members, verdict } from "./workflow.rules";
import { runRecorder } from "./workflow.runs";
import type { WorkflowMongo } from "./workflow.service";

// The issues module passes the transaction of its write, the project locked.
const followedBy = async (
  mongo: unknown,
  projectId: ObjectId,
  type: MovingIssue["type"],
) => {
  const workflows = await (mongo as WorkflowMongo).db.workflows.findMany({
    filter: { projectId },
  });
  return applicable(workflows, type);
};

// Throws for the first condition of the list that does not hold.
async function checkConditions(
  mongo: WorkflowMongo,
  issue: MovingIssue,
  conditions: readonly ConditionDocument[],
  mover: Mover,
  to: string,
) {
  if (conditions.length === 0) return;
  const has = (kind: ConditionDocument["kind"]) =>
    conditions.some((condition) => condition.kind === kind);
  const fields = has("requiredField")
    ? await mongo.db.customFields.findMany({
        filter: { projectId: issue.projectId },
      })
    : [];
  const openChildren =
    has("childrenDone") &&
    (await withOpenChildren(mongo, [issue._id])).has(issue.id);
  const role = has("role") ? await mover.role() : null;
  const [failed] = failedConditions(conditions, {
    issue,
    fields,
    openChildren,
    role,
  });
  if (!failed) return;
  const phrase = conditionPhrase(failed, fields, localeOfRequest());
  throw conditionFailed(to, phrase);
}

// What the issues module asks before it writes a status.
export const workflowGate: StatusGate = {
  async entry(mongo, projectId, type) {
    const inside = members(await followedBy(mongo, projectId, type));
    return (status) =>
      !inside || inside.has(status.id)
        ? null
        : statusNotInWorkflow(status.name);
  },
  async move(mongo, issue, target, mover) {
    const db = mongo as WorkflowMongo;
    const workflow = await followedBy(mongo, issue.projectId, issue.type);
    const from = issue.statusId.toHexString();
    const refused = verdict(workflow, from, target.id);
    if (refused === "status-not-in-workflow") {
      throw statusNotInWorkflow(target.name);
    }
    if (refused === "transition-not-allowed") {
      const status = await db.db.statuses.findById(issue.statusId);
      throw transitionNotAllowed(status?.name ?? "", target.name);
    }
    const transition = governing(workflow, from, target.id);
    if (!transition) return null;
    // A transition stored before A37 has neither list.
    const { conditions = [], effects = [] } = transition;
    await checkConditions(db, issue, conditions, mover, target.name);
    if (effects.length === 0) return null;
    return runRecorder(db, transition, mover.organisationId);
  },
};
