import { defineModule } from "@softistx/alxia-modules";
import { defineCodes } from "../../i18n/define-codes";
import { registerStatusGate } from "../issues/public";
import { registerStatusRemoval } from "../projects/public";
import { dropStatus } from "./workflow.cleanup";
import { workflowGate } from "./workflow.gate";
import workflowTypeDefs from "./workflow.graphqls" with { type: "text" };
import { workflowRuns, workflows } from "./workflow.model";
import { workflowResolvers } from "./workflow.resolver";

// Both run inside the other module's transaction.
registerStatusGate(workflowGate);
registerStatusRemoval(dropStatus);

// The statuses and moves a project allows. It owns no permission: reading
// follows `project:read`, writing `project:manage`.
export const workflowModule = defineModule({
  name: "workflow",
  dependsOn: [
    "access",
    "organisations",
    "projects",
    "issues",
    "fields",
    "comments",
    "automations",
  ],
  collections: { workflows, workflowRuns },
  typeDefs: [workflowTypeDefs],
  resolvers: workflowResolvers as never,
  codes: defineCodes("workflow", [
    "invalid",
    "stale-version",
    "status-not-in-workflow",
    "transition-not-allowed",
    "condition-failed",
  ]),
});
