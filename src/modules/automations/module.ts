import { defineModule } from "@softistx/alxia-modules";
import { defineCodes } from "../../i18n/define-codes";
import { registerActivityRecorded } from "../activity/public";
import automationsTypeDefs from "./automations.graphqls" with { type: "text" };
import { enqueueAutomations } from "./automations.matcher";
import { automationRules, automationRuns } from "./automations.model";
import { automationsResolvers } from "./automations.resolver";

// Every journalled change of an issue may set off the project's rules, which
// run in the background (automations.engine.ts).
registerActivityRecorded((mongo, recorded) =>
  enqueueAutomations(mongo, recorded),
);

// A project's automation rules and their run log. It owns no permission:
// reading follows `project:read`, writing `project:manage`.
export const automationsModule = defineModule({
  name: "automations",
  dependsOn: [
    "access",
    "organisations",
    "projects",
    "fields",
    "issues",
    "comments",
    "activity",
    "notifications",
  ],
  collections: { automationRules, automationRuns },
  typeDefs: [automationsTypeDefs],
  resolvers: automationsResolvers as never,
  codes: defineCodes("automations", [
    "not-found",
    "invalid-rule",
    "too-many",
    "name-taken",
    "interrupted",
  ]),
});
