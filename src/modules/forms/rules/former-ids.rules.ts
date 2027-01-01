import type { FormDefinition, FormField, FormMapping } from "../models";

// A question linked to a global field gives its options the field's ids. What
// was stored under the ids they had (a link's mappings, the answers of an
// earlier version) still names them, so each option keeps its former ids.

type Option = FormField["options"][number];

export const optionIdsOf = (option: Option) => [
  option.id,
  ...(option.formerIds ?? []),
];

// The option under `id`, remembering what it was called before.
export function reidentified(option: Option, id: string): Option {
  if (id === option.id) return option;
  const formerIds = [...new Set(optionIdsOf(option))].filter(
    (one) => one !== id,
  );
  return { ...option, id, formerIds };
}

const folded = (label: string) => label.trim().toLowerCase();

// The stored option this one is: of the same id, else, on a question just
// linked to a global field, of the same label.
function before(option: Option, field: FormField, stored: FormField) {
  const same = stored.options.find((one) => one.id === option.id);
  const linkedNow =
    !!field.customFieldId && field.customFieldId !== stored.customFieldId;
  if (same || !linkedNow) return same;
  const kept = new Set(field.options.map((one) => one.id));
  return stored.options.find(
    (one) => !kept.has(one.id) && folded(one.label) === folded(option.label),
  );
}

function carried(field: FormField, stored: FormField | undefined): FormField {
  if (!stored) return field;
  const taken = new Set(field.options.map((option) => option.id));
  const options = field.options.map((option) => {
    const old = before(option, field, stored);
    const formerIds = old
      ? optionIdsOf(old).filter((id) => !taken.has(id))
      : [];
    return formerIds.length > 0 ? { ...option, formerIds } : option;
  });
  return { ...field, options };
}

// A saved definition with the former ids the stored draft held, and those of a
// question this save links. A client never sends them.
export function keptFormerIds(
  definition: FormDefinition,
  stored: FormDefinition | undefined,
): FormDefinition {
  const fields = (stored?.groups ?? []).flatMap((group) => group.fields);
  const byId = new Map(fields.map((field) => [field.id, field]));
  const groups = definition.groups.map((group) => ({
    ...group,
    fields: group.fields.map((field) => carried(field, byId.get(field.id))),
  }));
  return { ...definition, groups };
}

const optionsNamed = (
  questionId: string,
  definitions: readonly (FormDefinition | null | undefined)[],
) =>
  definitions
    .flatMap((definition) => definition?.groups ?? [])
    .flatMap((group) => group.fields)
    .filter((field) => field.id === questionId)
    .flatMap((field) => field.options);

// The mappings with each pair said under every id its option ever had, so that
// an answer sent under any version finds it. A stored pair wins over another's
// former id.
export function aliasedMappings(
  mappings: readonly FormMapping[],
  ...definitions: (FormDefinition | null | undefined)[]
): FormMapping[] {
  return mappings.map((mapping) => {
    const known = optionsNamed(mapping.questionId, definitions).map(
      optionIdsOf,
    );
    const seen = new Set(mapping.options.map((pair) => pair.optionId));
    const aliases = mapping.options.flatMap(({ optionId, fieldOptionId }) =>
      known
        .filter((ids) => ids.includes(optionId))
        .flat()
        .filter((id) => !seen.has(id) && !!seen.add(id))
        .map((id) => ({ optionId: id, fieldOptionId })),
    );
    return { ...mapping, options: [...mapping.options, ...aliases] };
  });
}
