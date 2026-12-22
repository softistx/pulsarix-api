import type { Role } from "../../core/access";
import { appliesTo, type CustomFieldDocument } from "../fields/public";
import { type MovingIssue, pointTypes } from "../issues/public";
import type { ConditionDocument } from "./workflow.model";

export type FieldFacts = Pick<
  CustomFieldDocument,
  "id" | "name" | "types" | "archivedAt"
>;

// What conditions are judged on. A member no condition reads may be left
// empty.
export interface ConditionFacts {
  issue: MovingIssue;
  fields: readonly FieldFacts[];
  openChildren: boolean;
  role: Role | null;
}

export const CUSTOM_FIELD = "fields.";

const filled = {
  assigneeId: (issue: MovingIssue) => !!issue.assigneeId,
  dueDate: (issue: MovingIssue) => !!issue.dueDate,
  startDate: (issue: MovingIssue) => !!issue.startDate,
  priority: (issue: MovingIssue) => issue.priority !== "none",
  // Only the types that carry points are held to them.
  points: (issue: MovingIssue) =>
    !pointTypes.includes(issue.type) || typeof issue.points === "number",
  description: (issue: MovingIssue) => !!issue.description?.trim(),
  labelIds: (issue: MovingIssue) => issue.labelIds.length > 0,
};

export type BuiltInField = keyof typeof filled;

export const isBuiltInField = (field: string): field is BuiltInField =>
  Object.hasOwn(filled, field);

const isEmpty = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0);

// A field nobody can fill (deleted, archived, not of the issue's type) holds.
function isFilled(field: string, { issue, fields }: ConditionFacts): boolean {
  if (isBuiltInField(field)) return filled[field](issue);
  const id = field.slice(CUSTOM_FIELD.length);
  const custom = fields.find((f) => f.id === id);
  if (!custom || custom.archivedAt || !appliesTo(custom, issue.type)) {
    return true;
  }
  return !isEmpty(issue.fieldValues?.[id]);
}

export function conditionHolds(
  condition: ConditionDocument,
  facts: ConditionFacts,
): boolean {
  if (condition.kind === "childrenDone") return !facts.openChildren;
  if (condition.kind === "role") {
    return !!facts.role && !!condition.roles?.includes(facts.role);
  }
  return isFilled(condition.field ?? "", facts);
}

export const failedConditions = (
  conditions: readonly ConditionDocument[],
  facts: ConditionFacts,
) => conditions.filter((condition) => !conditionHolds(condition, facts));
