import type { FormCondition, RequestType } from "../models";

// A limit by request type is a condition on `type`. `types` remains what older
// clients send and read.

const EVERY: RequestType[] = ["bug", "question", "suggestion"];

export const onlyTypes = (
  types: readonly RequestType[],
): FormCondition | null =>
  types.length === 0
    ? null
    : {
        match: "all",
        rules: [{ question: "type", operator: "in", values: [...types] }],
      };

// The types a condition limits to, when it says nothing but the type; empty,
// every type, otherwise.
export function typesOf(
  condition: FormCondition | null | undefined,
): RequestType[] {
  const rules = condition?.rules ?? [];
  if (rules.length === 0 || rules.some((rule) => rule.question !== "type")) {
    return [];
  }
  const sets = rules.map((rule) => {
    const named = EVERY.filter((type) => rule.values.includes(type));
    if (rule.operator === "in") return named;
    return EVERY.filter((type) => !named.includes(type));
  });
  return EVERY.filter((type) =>
    condition?.match === "any"
      ? sets.some((set) => set.includes(type))
      : sets.every((set) => set.includes(type)),
  );
}

export interface ConditionInput {
  match: FormCondition["match"];
  rules: {
    question: string;
    operator: FormCondition["rules"][number]["operator"];
    values?: string[] | null;
  }[];
}

const normalised = (input: ConditionInput): FormCondition | null =>
  input.rules.length === 0
    ? null
    : {
        match: input.match,
        rules: input.rules.map((rule) => ({
          question: rule.question.trim(),
          operator: rule.operator,
          values: [...new Set((rule.values ?? []).map((v) => v.trim()))],
        })),
      };

// The stored condition under a new limit by type. An "any of" that also reads
// other questions cannot be said with types, and is kept as it is.
function limited(
  stored: FormCondition | null,
  types: readonly RequestType[],
): FormCondition | null {
  const others = (stored?.rules ?? []).filter(
    (rule) => rule.question !== "type",
  );
  if (others.length === 0) return onlyTypes(types);
  if (stored?.match === "any" && (stored.rules.length ?? 0) > 1) return stored;
  const limit = onlyTypes(types)?.rules ?? [];
  return { match: "all", rules: [...limit, ...others] };
}

// The condition a save leaves on a group or a question. `condition` wins; left
// out, `types` changes the stored one only when it differs from what the stored
// one reads as; both left out keep it.
export function mergedCondition(
  input: {
    condition?: ConditionInput | null | undefined;
    types?: RequestType[] | null | undefined;
  },
  stored: FormCondition | null,
): FormCondition | null {
  if (input.condition !== undefined) {
    return input.condition ? normalised(input.condition) : null;
  }
  if (input.types === undefined) return stored;
  const types = input.types ?? [];
  const before = typesOf(stored);
  const same =
    before.length === new Set(types).size &&
    before.every((type) => types.includes(type));
  return same ? stored : limited(stored, types);
}
