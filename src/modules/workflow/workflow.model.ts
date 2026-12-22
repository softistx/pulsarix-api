import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { roles } from "../../core/access";
import { actors } from "../../core/shared/actors";
import { action, outcome, RUN_TTL, step } from "../automations/public";
import { templateType } from "../projects/public";

// What a move needs: `field` for `requiredField` (as the journal names it),
// `roles` for `role`.
const condition = z.object({
  kind: z.enum(["requiredField", "childrenDone", "role"]),
  field: z.string().nullable().default(null),
  roles: z.array(z.enum(roles)).nullable().default(null),
});
export type ConditionDocument = z.infer<typeof condition>;

// A move the workflow allows; `from` null is from any status. `effects` are
// stored as the automations' actions.
const transition = z.object({
  id: objectId(),
  from: objectId().nullable().default(null),
  to: objectId(),
  conditions: z.array(condition).default([]),
  effects: z.array(action).default([]),
});
export type TransitionDocument = z.infer<typeof transition>;

// The workflow of a project (`type` null) or of one of its issue types. The
// project's own covers every status, so only a type's stores `statusIds`.
export const workflows = defineCollection({
  name: "workflows",
  schema: z.object({
    _id: id(),
    projectId: objectId(),
    type: templateType.nullable().default(null),
    statusIds: z.array(objectId()).default([]),
    transitions: z.array(transition).default([]),
  }),
  timestamps: true,
  optimisticLock: true,
  actors,
  indexes: [
    {
      key: { projectId: 1, type: 1 },
      unique: true,
      name: "workflows_projectIdTypeUnique",
    },
  ],
});
export type WorkflowDocument = ReadDocumentOf<typeof workflows>;

// The effects of one move. `actions` are the transition's as the issue moved,
// so that a retry resumes the same list after `steps`; `outcome` is null while
// it is running.
export const workflowRuns = defineCollection({
  name: "workflowRuns",
  schema: z.object({
    _id: id(),
    transitionId: objectId(),
    projectId: objectId(),
    issueId: objectId(),
    issueKey: z.string(),
    at: z.date(),
    outcome: outcome.nullable().default(null),
    actions: z.array(action).default([]),
    steps: z.array(step).default([]),
    error: z.string().nullable().default(null),
  }),
  timestamps: true,
  actors,
  indexes: [
    { key: { projectId: 1, _id: -1 }, name: "workflowRuns_projectId" },
    // The sweep's: the runs without an outcome, oldest first.
    { key: { outcome: 1, at: 1 }, name: "workflowRuns_outcomeAt" },
    {
      key: { at: 1 },
      expireAfterSeconds: RUN_TTL,
      name: "workflowRuns_atTtl",
    },
  ],
});
export type WorkflowRunDocument = ReadDocumentOf<typeof workflowRuns>;
