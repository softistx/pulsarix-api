import type { FieldChange } from "../../core/shared/changes";
import type { ActivityVerb } from "../activity/public";
import type { Condition, Trigger, TriggerKind } from "./automations.model";

export const MAX_RULES = 50;

// The built-in fields `fieldChanged` can watch, as the activity journal names
// them (the status has its own trigger). A custom field is `fields.<id>`.
export const WATCHED_FIELDS: readonly string[] = [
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
];

export interface IssueEvent {
  verb: ActivityVerb;
  changes: readonly FieldChange[];
}

const edits = (verb: ActivityVerb) => verb === "updated" || verb === "moved";

// The kinds of trigger an event can set off; none for comments and deletions.
export function kindsOf({ verb, changes }: IssueEvent): TriggerKind[] {
  if (verb === "created") return ["issueCreated"];
  if (!edits(verb)) return [];
  const kinds: TriggerKind[] = [];
  if (changes.some((c) => c.field === "statusId")) kinds.push("statusChanged");
  if (changes.some((c) => c.field !== "statusId" && c.field !== "rank")) {
    kinds.push("fieldChanged");
  }
  return kinds;
}

export function triggerMatches(trigger: Trigger, event: IssueEvent): boolean {
  if (!kindsOf(event).includes(trigger.kind)) return false;
  if (trigger.kind === "issueCreated") return true;
  if (trigger.kind === "fieldChanged") {
    return event.changes.some((c) => c.field === trigger.field);
  }
  return event.changes.some(
    (c) =>
      c.field === "statusId" &&
      (!trigger.fromStatusId || c.from === trigger.fromStatusId) &&
      (!trigger.toStatusId || c.to === trigger.toStatusId),
  );
}

export interface ConditionSubject {
  type: string;
  priority: string;
  labelIds: readonly string[];
}

// Every condition holds. On labels, `is` and `anyOf` mean the issue carries
// one of the values, `isNot` that it carries none.
export function conditionsHold(
  conditions: readonly Condition[],
  issue: ConditionSubject,
): boolean {
  return conditions.every(({ kind, operator, values }) => {
    const found =
      kind === "label"
        ? issue.labelIds.some((id) => values.includes(id))
        : values.includes(kind === "type" ? issue.type : issue.priority);
    return operator === "isNot" ? !found : found;
  });
}

export function outcomeOf(
  steps: readonly { outcome: "done" | "skipped" | "failed" }[],
): "done" | "skipped" | "failed" {
  if (steps.some((s) => s.outcome === "failed")) return "failed";
  return steps.some((s) => s.outcome === "done") ? "done" : "skipped";
}
