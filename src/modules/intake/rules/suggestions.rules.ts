import {
  type CustomFieldDocument,
  isChoice,
  memberOf,
  parsedValue,
  type ShownValue,
  type ValueInput,
} from "../../fields/public";
import type { FormDefinition } from "../../forms/public";
import type { RequestAnswer } from "../models";

// A request's answers as values of its project's custom fields, to prefill the
// issues the team makes from it.

export interface SuggestedValue {
  value: ShownValue;
  // The field's own: empty is every issue type.
  issueTypes: CustomFieldDocument["types"];
}

// The answer as the field takes it today: the options it no longer has are
// dropped.
function inputOf(
  field: CustomFieldDocument,
  answer: RequestAnswer,
): ValueInput {
  if (!isChoice(field.kind)) {
    const member = memberOf[field.kind] as "text" | "number" | "date";
    return { [member]: answer[member] };
  }
  const chosen = new Set(answer.options.map((option) => option.id));
  const optionIds = field.options
    .map((option) => option.id.toHexString())
    .filter((id) => chosen.has(id));
  return { optionIds };
}

function suggestionOf(
  field: CustomFieldDocument,
  answer: RequestAnswer,
): SuggestedValue | null {
  const usable = !field.archivedAt && field.kind !== "person";
  if (!usable || field.kind !== answer.kind) return null;
  const input = inputOf(field, answer);
  const parsed = parsedValue(field, input);
  if ("problem" in parsed || parsed.value === null) return null;
  return {
    value: { ...input, fieldId: field.id, kind: field.kind },
    issueTypes: field.types,
  };
}

// In the answers' order, each project field once. `definition` is the one of
// the version the request was sent with, `fields` the project's.
export function suggestionsOf(
  answers: readonly RequestAnswer[],
  definition: FormDefinition,
  fields: readonly CustomFieldDocument[],
): SuggestedValue[] {
  const asked = definition.groups.flatMap((group) => group.fields);
  const fieldOf = new Map(asked.map((one) => [one.id, one.customFieldId]));
  const byId = new Map(fields.map((field) => [field.id, field]));
  const found = new Map<string, SuggestedValue>();
  for (const answer of answers) {
    const field = byId.get(fieldOf.get(answer.fieldId) ?? "");
    if (!field || found.has(field.id)) continue;
    const suggestion = suggestionOf(field, answer);
    if (suggestion) found.set(field.id, suggestion);
  }
  return [...found.values()];
}
