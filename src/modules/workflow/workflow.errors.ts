import { fail } from "../../core/shared/errors";
import { pick } from "../../i18n/chain";
import type { Locale } from "../../i18n/locale";
import { conditionTexts } from "../../i18n/texts.workflow";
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
  const texts = pick(conditionTexts, locale);
  if (condition.kind === "childrenDone") return texts.childrenDone;
  if (condition.kind === "role") {
    return texts.role(
      (condition.roles ?? []).map((role) => texts.roles[role]).join(", "),
    );
  }
  const field = condition.field ?? "";
  const custom = fields.find((f) => `${CUSTOM_FIELD}${f.id}` === field);
  return texts.requiredField(custom?.name ?? texts.fields[field] ?? field);
}

export const conditionFailed = (to: string, condition: string) =>
  fail("workflow.errors.condition-failed", {
    params: { to, condition },
    status: 409,
  });
