import { fail } from "../../core/shared/errors";
import { isApiKey } from "../../i18n/base";
import type { Locale } from "../../i18n/locale";
import { say } from "../../i18n/say";
import { CUSTOM_FIELD, type FieldFacts } from "./workflow.conditions.rules";
import type { ConditionDocument } from "./workflow.model";

export const workflowInvalid = (field: string) =>
  fail("workflow.errors.invalid", { status: 400, field });

export const workflowStale = () =>
  fail("workflow.errors.stale-version", { status: 409 });

export const statusNotInWorkflow = (status: string) =>
  fail("workflow.errors.status-not-in-workflow", {
    params: { status },
    status: 409,
  });

export const transitionNotAllowed = (from: string, to: string) =>
  fail("workflow.errors.transition-not-allowed", {
    params: { from, to },
    status: 409,
  });

// A condition as the refusal words it.
export function conditionPhrase(
  condition: ConditionDocument,
  fields: readonly FieldFacts[],
  locale: Locale,
): string {
  if (condition.kind === "childrenDone") {
    return say("workflow.condition.childrenDone", locale);
  }
  if (condition.kind === "role") {
    const roles = (condition.roles ?? [])
      .map((role) => say(`workflow.role.${role}`, locale))
      .join(", ");
    return say("workflow.condition.role", locale, { roles });
  }
  const field = condition.field ?? "";
  const custom = fields.find((f) => `${CUSTOM_FIELD}${f.id}` === field);
  const key = `workflow.field.${field}`;
  const name = custom?.name ?? (isApiKey(key) ? say(key, locale) : field);
  return say("workflow.condition.requiredField", locale, { field: name });
}

export const conditionFailed = (to: string, condition: string) =>
  fail("workflow.errors.condition-failed", {
    params: { to, condition },
    status: 409,
  });
