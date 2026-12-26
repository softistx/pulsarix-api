import {
  type CustomFieldDocument,
  isChoice,
  memberOf,
  parsedValue,
  type ShownValue,
  type ValueInput,
} from "../../fields/public";
import type { FormMapping } from "../../forms/public";
import type { RequestAnswer } from "../models";

// A request's answers as values of its project's custom fields, to prefill the
// issues the team makes from it.

export interface SuggestedValue {
  value: ShownValue;
  // The field's own: empty is every issue type.
  issueTypes: CustomFieldDocument["types"];
}

// The answer as the field takes it today: each chosen option as the field
// option the mapping pairs it with, those without a pair or gone being dropped.
function inputOf(
  field: CustomFieldDocument,
  answer: RequestAnswer,
  mapping: FormMapping,
): ValueInput {
  if (!isChoice(field.kind)) {
    const member = memberOf[field.kind] as "text" | "number" | "date";
    return { [member]: answer[member] };
  }
  const chosen = new Set(answer.options.map((option) => option.id));
  const paired = new Set(
    mapping.options
      .filter((pair) => chosen.has(pair.optionId))
      .map((pair) => pair.fieldOptionId.toHexString()),
  );
  const optionIds = field.options
    .map((option) => option.id.toHexString())
    .filter((id) => paired.has(id));
  return { optionIds };
}

function suggestionOf(
  field: CustomFieldDocument,
  answer: RequestAnswer,
  mapping: FormMapping,
): SuggestedValue | null {
  const usable = !field.archivedAt && field.kind !== "person";
  if (!usable || field.kind !== answer.kind) return null;
  const input = inputOf(field, answer, mapping);
  const parsed = parsedValue(field, input);
  if ("problem" in parsed || parsed.value === null) return null;
  return {
    value: { ...input, fieldId: field.id, kind: field.kind },
    issueTypes: field.types,
  };
}

// In the answers' order, each project field once. `mappings` are those of the
// project's link to the request's form, `fields` the project's.
export function suggestionsOf(
  answers: readonly RequestAnswer[],
  mappings: readonly FormMapping[],
  fields: readonly CustomFieldDocument[],
): SuggestedValue[] {
  const mapped = new Map(mappings.map((one) => [one.questionId, one]));
  const byId = new Map(fields.map((field) => [field.id, field]));
  const found = new Map<string, SuggestedValue>();
  for (const answer of answers) {
    const mapping = mapped.get(answer.fieldId);
    const field = mapping && byId.get(mapping.customFieldId.toHexString());
    if (!mapping || !field || found.has(field.id)) continue;
    const suggestion = suggestionOf(field, answer, mapping);
    if (suggestion) found.set(field.id, suggestion);
  }
  return [...found.values()];
}
