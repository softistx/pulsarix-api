import type { ObjectId } from "mongodb";
import { idOrInvalid } from "../../../core/shared/ids";
import type { IssueTemplateDocument } from "../../projects/public";
import {
  type IssueDocument,
  type Priority,
  priorityLevel,
  type TextFormat,
  textVersionOf,
  typeOf,
} from "../issues.model";
import type { CreateIssueInput, UpdateIssueInput } from "../issues.types";
import { distinct } from "../issues.validation";

type TemplateOf = Pick<
  IssueTemplateDocument,
  "description" | "priority" | "labelIds"
>;

// The fields whose change the activity journal records. A move is the status
// and the rank.
export const TRACKED = [
  "title",
  "type",
  "description",
  "priority",
  "assigneeId",
  "labelIds",
  "parentId",
  "startDate",
  "dueDate",
  "estimateHours",
  "points",
] as const;
export const CREATED = [...TRACKED, "statusId"] as const;
export const MOVED = ["statusId", "rank"] as const;
// What planning an issue changes (sprints module): its sprint.
export const PLANNED = ["sprintId"] as const;

// A value that is neither left out (undefined) nor cleared (null).
export function isSet<T>(value: T | null | undefined): value is T {
  return value !== undefined && value !== null;
}

// An id given as a string, as an ObjectId; an empty one is no id.
export function optionalId(
  id: string | null | undefined,
  path: string,
): ObjectId | null {
  return id ? idOrInvalid(id, path) : null;
}

// The input of a creation with its type's template under it (plan §20, A31):
// each field the creator left out (a blank description included) takes the
// template's; a field given keeps its own, an empty list of labels included.
export function withTemplate(
  input: CreateIssueInput,
  template: TemplateOf | undefined,
): CreateIssueInput {
  if (!template) return input;
  return {
    ...input,
    description: input.description?.trim()
      ? input.description
      : template.description,
    priority: input.priority ?? template.priority,
    labelIds: input.labelIds ?? template.labelIds.map((id) => id.toHexString()),
  };
}

// The format of a new issue's description, from the creation as asked (before
// the template): only a client report's own text is plain.
export const createdFormat = (given: CreateIssueInput): TextFormat =>
  given.clientReportId && given.description?.trim() ? "plain" : "markdown";

// The fields of a new issue.
export function newIssue(
  input: CreateIssueInput,
  place: {
    projectId: ObjectId;
    statusId: ObjectId;
    number: number;
    key: string;
    rank: string;
    planRank: string;
    reporterId: string;
    descriptionFormat: TextFormat;
  },
) {
  const level: Priority = input.priority ?? "none";
  return {
    projectId: place.projectId,
    number: place.number,
    key: place.key,
    title: input.title.trim(),
    type: input.type ?? ("task" as const),
    description: input.description?.trim() ?? "",
    descriptionFormat: place.descriptionFormat,
    statusId: place.statusId,
    priority: level,
    priorityLevel: priorityLevel[level],
    priorityOrigin: input.priorityOrigin ?? ("team" as const),
    assigneeId: input.assigneeId ?? null,
    labelIds: distinct(input.labelIds ?? [], "labelIds"),
    parentId: optionalId(input.parentId, "parentId"),
    startDate: input.startDate ?? null,
    dueDate: input.dueDate ?? null,
    estimateHours: input.estimateHours ?? null,
    points: input.points ?? null,
    rank: place.rank,
    // A new issue goes to the end of the backlog, until planned.
    planRank: place.planRank,
    reporterId: place.reporterId,
    clientReportId: input.clientReportId ?? null,
    watcherIds: [],
  };
}

// Whether `input` would change the title or the description; the value already
// stored is no change.
export function rewritesText(
  input: UpdateIssueInput,
  issue: IssueDocument,
): boolean {
  const title = input.title?.trim();
  const description = input.description?.trim();
  return (
    (Boolean(title) && title !== issue.title) ||
    (isSet(description) && description !== issue.description)
  );
}

// Whether `input` changes a text that moved on since the version it names.
export const staleText = (
  input: UpdateIssueInput,
  issue: IssueDocument,
): boolean =>
  isSet(input.textVersion) &&
  input.textVersion !== textVersionOf(issue) &&
  rewritesText(input, issue);

// What an update writes: a field left out stays as it is.
export function updatedFields(input: UpdateIssueInput, issue: IssueDocument) {
  const title = input.title?.trim();
  const description = input.description?.trim();
  return {
    ...(title && { title }),
    // A type equal to the effective one (a legacy issue reads as a task) is no change.
    ...(isSet(input.type) &&
      input.type !== typeOf(issue) && { type: input.type }),
    ...(isSet(description) && { description }),
    // A text a member really rewrote is markdown; the same text keeps its own.
    ...(isSet(description) &&
      description !== issue.description && {
        descriptionFormat: "markdown" as const,
      }),
    ...(rewritesText(input, issue) && {
      textVersion: textVersionOf(issue) + 1,
    }),
    ...(isSet(input.priority) && {
      priority: input.priority,
      priorityLevel: priorityLevel[input.priority],
      // A member who changes the priority owns it from then on.
      ...(input.priority !== issue.priority && {
        priorityOrigin: "team" as const,
      }),
    }),
    ...(input.assigneeId !== undefined && { assigneeId: input.assigneeId }),
    ...(isSet(input.labelIds) && {
      labelIds: distinct(input.labelIds, "labelIds"),
    }),
    ...(input.parentId !== undefined && {
      parentId: optionalId(input.parentId, "parentId"),
    }),
    ...(input.startDate !== undefined && { startDate: input.startDate }),
    ...(input.dueDate !== undefined && { dueDate: input.dueDate }),
    ...(input.estimateHours !== undefined && {
      estimateHours: input.estimateHours,
    }),
    ...(input.points !== undefined && { points: input.points }),
  };
}
