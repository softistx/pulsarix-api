import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { actors } from "../../core/shared/actors";
import { templateType } from "../projects/public";

// A move the workflow allows; `from` null is from any status.
const transition = z.object({
  id: objectId(),
  from: objectId().nullable().default(null),
  to: objectId(),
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
