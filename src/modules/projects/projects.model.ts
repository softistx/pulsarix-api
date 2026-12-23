import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { accountId, actors } from "../../core/shared/actors";

// The key of a project, the prefix of its issues (`ABC-1`): 2 to 10 capital
// letters and digits, starting with a letter. One regex, so the collection's
// validator carries it as well.
export const projectKey = z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/);

// The icon of a project: a stored value of the UI's icon field, `family/style/name`
// (`classic/duotone/house`), three lower-case segments, 100 characters at most.
export const projectIcon = z
  .string()
  .max(100)
  .regex(/^[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+$/);

// A colour as `#rrggbb`.
export const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/);

// The categories of a workflow, in the order a default workflow lists them.
// `triage` holds what intake brings in before a member accepts it.
export const statusCategory = z.enum([
  "triage",
  "backlog",
  "todo",
  "inProgress",
  "done",
  "cancelled",
]);
export type StatusCategory = z.infer<typeof statusCategory>;

// What a reporter sees of a status (plan §19): four fixed states, whatever the
// workflow's own names are. The names themselves never leave the team.
export const publicState = z.enum([
  "received",
  "inProgress",
  "resolved",
  "declined",
]);
export type PublicState = z.infer<typeof publicState>;

// The state a category maps to until the team sets one.
export const defaultPublicState: Record<StatusCategory, PublicState> = {
  triage: "received",
  backlog: "received",
  todo: "received",
  inProgress: "inProgress",
  done: "resolved",
  cancelled: "declined",
};

// The state of a status: its own, or its category's. Statuses stored before
// widget v3 lack the field (the mongo layer applies no schema default on read),
// so every reader goes through this.
export const publicStateOfStatus = (status: {
  category: StatusCategory;
  publicState?: PublicState | null | undefined;
}): PublicState => status.publicState ?? defaultPublicState[status.category];

// A project, in the organisation's database: the key is unique there, so
// unique per organisation (the database is the organisation's). Changing the
// key rewrites the issues' keys and keeps the old one in `previousKeys`, so old
// links still resolve; a key in use or in a project's `previousKeys` is taken.
export const projects = defineCollection({
  name: "projects",
  schema: z.object({
    _id: id(),
    key: projectKey,
    // The keys the project had before, so a link made with one still resolves.
    // Projects stored before key changes lack it: read `?? []`.
    previousKeys: z.array(projectKey).default([]),
    name: z.string().trim().min(1).max(200),
    description: z.string().max(10_000).default(""),
    // Null when the project has none; projects stored before icons lack it.
    icon: projectIcon.nullable().default(null),
    // The account leading the project, a member of the organisation.
    leadId: accountId.nullable().default(null),
    visibility: z.enum(["organisation"]).default("organisation"),
    archivedAt: z.date().nullable().default(null),
    // Sprints (plan §20.6): off by default, a project behaves as it always did.
    // Projects stored before sprints lack both: read false and 2.
    sprintsEnabled: z.boolean().default(false),
    sprintLengthWeeks: z.number().int().min(1).max(4).default(2),
  }),
  timestamps: true,
  optimisticLock: true,
  actors,
  indexes: [
    { key: { key: 1 }, unique: true, name: "projects_keyUnique" },
    { key: { previousKeys: 1 }, name: "projects_previousKeys" },
    // Unused since search matches inside words (#34). Kept for one release, as
    // the version it replaces still queries it during a deploy.
    {
      key: { key: "text", name: "text", description: "text" },
      weights: { key: 10, name: 10, description: 1 },
      default_language: "none",
      name: "projects_text",
    },
  ],
});
export type ProjectDocument = ReadDocumentOf<typeof projects>;

// A step of a project's workflow. `order` is its place, 0-based and gap-free
// (`reorderStatuses` rewrites it as a whole).
export const statuses = defineCollection({
  name: "statuses",
  schema: z.object({
    _id: id(),
    projectId: objectId(),
    name: z.string().trim().min(1).max(100),
    category: statusCategory,
    // Shown to the reporter in its place; absent until set (see above).
    publicState: publicState.optional(),
    order: z.number().int().min(0),
    colour,
  }),
  timestamps: true,
  optimisticLock: true,
  actors,
  indexes: [
    { key: { projectId: 1, order: 1 }, name: "statuses_projectIdOrder" },
    {
      key: { projectId: 1, name: 1 },
      unique: true,
      name: "statuses_projectIdNameUnique",
    },
  ],
});
export type StatusDocument = ReadDocumentOf<typeof statuses>;

export const labels = defineCollection({
  name: "labels",
  schema: z.object({
    _id: id(),
    projectId: objectId(),
    name: z.string().trim().min(1).max(100),
    colour,
  }),
  timestamps: true,
  optimisticLock: true,
  actors,
  indexes: [
    {
      key: { projectId: 1, name: 1 },
      unique: true,
      name: "labels_projectIdNameUnique",
      // Case-insensitive, as the lookups are ("bug" and "Bug" are one label):
      // sync rebuilds the index when its options change.
      collation: { locale: "en", strength: 2 },
    },
  ],
});
export type LabelDocument = ReadDocumentOf<typeof labels>;

// The issue types and priorities a template is for. They are the issues
// module's values, written out here because projects does not import issues.
export const templateType = z.enum(["epic", "story", "task", "bug", "subTask"]);
export type TemplateType = z.infer<typeof templateType>;
export const templatePriority = z.enum([
  "none",
  "low",
  "medium",
  "high",
  "urgent",
]);
export type TemplatePriority = z.infer<typeof templatePriority>;

// What a new issue of a type starts with, for each field its creator leaves
// out (plan §20, A31): at most one per project and type. The description is a
// plain string, as the issues' own.
export const issueTemplates = defineCollection({
  name: "issueTemplates",
  schema: z.object({
    _id: id(),
    projectId: objectId(),
    type: templateType,
    description: z.string().max(50_000).default(""),
    priority: templatePriority.default("none"),
    labelIds: z.array(objectId()).default([]),
  }),
  timestamps: true,
  actors,
  indexes: [
    {
      key: { projectId: 1, type: 1 },
      unique: true,
      name: "issueTemplates_projectIdTypeUnique",
    },
  ],
});
export type IssueTemplateDocument = ReadDocumentOf<typeof issueTemplates>;
