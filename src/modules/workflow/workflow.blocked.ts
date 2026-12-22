import type { Context } from "../../http/context";
import { dataLoaders } from "../data-loaders";
import { type IssueDocument, typeOf } from "../issues/public";
import { failedConditions } from "./workflow.conditions.rules";
import type { WorkflowDocument } from "./workflow.model";
import { governing, verdict } from "./workflow.rules";

// Where the transition rules let an issue go among `statuses`, each with the
// conditions that do not hold now, for the viewer. Only what some condition
// reads is loaded.
export async function offered<Status extends { id: string }>(
  ctx: Context,
  issue: IssueDocument,
  workflow: WorkflowDocument | null,
  statuses: readonly Status[],
) {
  const from = issue.statusId.toHexString();
  const allowed = statuses.filter(
    (status) =>
      status.id !== from && verdict(workflow, from, status.id) === "allowed",
  );
  const moves = allowed.map((status) => ({
    status,
    conditions: governing(workflow, from, status.id)?.conditions ?? [],
  }));
  const kinds = new Set(moves.flatMap((m) => m.conditions.map((c) => c.kind)));
  const loaders = dataLoaders(ctx);
  const [fields, openChildren, role] = await Promise.all([
    kinds.has("requiredField")
      ? loaders.fields.byProject.load(issue.projectId.toHexString())
      : [],
    kinds.has("childrenDone")
      ? loaders.workflow.openChildren.load(issue.id)
      : false,
    kinds.has("role") ? loaders.workflow.viewerRole() : null,
  ]);
  const facts = {
    issue: { ...issue, type: typeOf(issue) },
    fields,
    openChildren,
    role,
  };
  return moves.map(({ status, conditions }) => ({
    status,
    blockedBy: failedConditions(conditions, facts),
  }));
}
