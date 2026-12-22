import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { actors } from "../../core/shared/actors";

export const triggerKind = z.enum([
  "issueCreated",
  "statusChanged",
  "fieldChanged",
  "dueDatePassed",
  "sprintStarted",
  "sprintClosed",
]);
export type TriggerKind = z.infer<typeof triggerKind>;

// When a rule runs. `from`/`to` narrow `statusChanged` (null is any); `field`
// is what `fieldChanged` watches, as the activity journal names it.
const trigger = z.object({
  kind: triggerKind,
  fromStatusId: z.string().nullable().default(null),
  toStatusId: z.string().nullable().default(null),
  field: z.string().nullable().default(null),
});
export type Trigger = z.infer<typeof trigger>;

const condition = z.object({
  kind: z.enum(["type", "priority", "label"]),
  operator: z.enum(["is", "isNot", "anyOf"]),
  values: z.array(z.string()),
});
export type Condition = z.infer<typeof condition>;

const valueInput = z.object({
  text: z.string().nullable().optional(),
  number: z.number().nullable().optional(),
  date: z.date().nullable().optional(),
  optionIds: z.array(z.string()).nullable().optional(),
  personId: z.string().nullable().optional(),
});

// The effects of automations.effects.ts, as stored; `customKind` is the custom
// field's kind, for reading the value back.
export const action = z.object({
  kind: z.enum(["assign", "setField", "move", "comment", "notify"]),
  memberId: z.string().nullable().default(null),
  priority: z
    .enum(["none", "low", "medium", "high", "urgent"])
    .nullable()
    .default(null),
  dueInDays: z.number().int().nullable().default(null),
  addLabelIds: z.array(z.string()).nullable().default(null),
  removeLabelIds: z.array(z.string()).nullable().default(null),
  custom: z
    .object({ fieldId: z.string(), value: valueInput.nullable() })
    .nullable()
    .default(null),
  customKind: z
    .enum(["text", "number", "date", "singleChoice", "multiChoice", "person"])
    .nullable()
    .default(null),
  statusId: z.string().nullable().default(null),
  body: z.string().nullable().default(null),
  memberIds: z.array(z.string()).nullable().default(null),
});
export type Action = z.infer<typeof action>;

export const automationRules = defineCollection({
  name: "automationRules",
  schema: z.object({
    _id: id(),
    projectId: objectId(),
    name: z.string().trim().min(1).max(100),
    nameKey: z.string(),
    enabled: z.boolean(),
    // Since when the rule has been waiting for its trigger: set when it is
    // made, switched back on or given another kind of trigger.
    // `dueDatePassed` leaves alone the due days before it.
    armedAt: z.date(),
    trigger,
    conditions: z.array(condition).default([]),
    actions: z.array(action),
  }),
  timestamps: true,
  optimisticLock: true,
  actors,
  indexes: [
    {
      key: { projectId: 1, nameKey: 1 },
      unique: true,
      name: "automationRules_projectIdNameKeyUnique",
    },
  ],
});
export type AutomationRuleDocument = ReadDocumentOf<typeof automationRules>;

export const outcome = z.enum(["done", "skipped", "failed"]);

export const step = z.object({
  action: z.enum(["assign", "setField", "move", "comment", "notify"]),
  outcome,
  errorCode: z.string().nullable().default(null),
});

// How long a run is kept, in seconds: 30 days.
export const RUN_TTL = 30 * 24 * 60 * 60;

// One rule's run for one occurrence of its trigger. `key` names the occurrence
// (`eventKey` of automations.rules.ts) and is unique per rule, so a job that is
// retried or enqueued again does not repeat it. `outcome` is null while it is running; `actions` are the rule's as the
// run started, so that a retry resumes the same list after `steps`.
export const automationRuns = defineCollection({
  name: "automationRuns",
  schema: z.object({
    _id: id(),
    ruleId: objectId(),
    projectId: objectId(),
    issueId: objectId(),
    issueKey: z.string(),
    key: z.string(),
    at: z.date(),
    outcome: outcome.nullable().default(null),
    actions: z.array(action).default([]),
    steps: z.array(step).default([]),
    error: z.string().nullable().default(null),
  }),
  timestamps: true,
  actors,
  indexes: [
    {
      key: { ruleId: 1, key: 1 },
      unique: true,
      name: "automationRuns_ruleIdKeyUnique",
    },
    { key: { ruleId: 1, _id: -1 }, name: "automationRuns_ruleId" },
    {
      key: { at: 1 },
      expireAfterSeconds: RUN_TTL,
      name: "automationRuns_ttl",
    },
  ],
});
export type AutomationRunDocument = ReadDocumentOf<typeof automationRuns>;
