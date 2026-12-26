// How a form's display conditions are evaluated. Pure and free of imports: the
// widget and the editor copy this file.

// What a question is answered with: chosen codes, a number, a text, or a date
// as YYYY-MM-DD.
export type Answer = string | number | readonly string[] | null | undefined;

export interface Rule {
  question: string;
  operator: "in" | "notIn" | "greaterThan" | "lessThan" | "filled" | "empty";
  values: readonly string[];
}

export interface Condition {
  match: "all" | "any";
  rules: readonly Rule[];
}

export interface Conditional {
  condition?: Condition | null | undefined;
}

export function answered(answer: Answer): boolean {
  if (answer === null || answer === undefined) return false;
  if (typeof answer === "number") return Number.isFinite(answer);
  if (typeof answer === "string") return answer.trim() !== "";
  return answer.length > 0;
}

// Without an answer only `empty` holds: `notIn` does not.
function holds(rule: Rule, answer: Answer): boolean {
  if (rule.operator === "empty") return !answered(answer);
  if (!answered(answer)) return false;
  if (rule.operator === "filled") return true;
  if (rule.operator === "in" || rule.operator === "notIn") {
    const chosen = Array.isArray(answer) ? answer : [String(answer)];
    const some = chosen.some((one) => rule.values.includes(one));
    return rule.operator === "in" ? some : !some;
  }
  const bound = rule.values[0];
  if (bound === undefined) return false;
  const compared =
    typeof answer === "number"
      ? answer - Number(bound)
      : String(answer).slice(0, 10).localeCompare(bound);
  return rule.operator === "greaterThan" ? compared > 0 : compared < 0;
}

export function matches(
  condition: Condition | null | undefined,
  answers: ReadonlyMap<string, Answer>,
): boolean {
  if (!condition || condition.rules.length === 0) return true;
  const test = (rule: Rule) => holds(rule, answers.get(rule.question));
  return condition.match === "any"
    ? condition.rules.some(test)
    : condition.rules.every(test);
}

// The ids of the questions shown, read top to bottom: a hidden one, itself or
// through its group, is unanswered for those below. `type`, the request's own
// type, is known wherever its question sits.
export function shownQuestions<
  F extends Conditional & { id: string; code: string },
>(
  groups: readonly (Conditional & { fields: readonly F[] })[],
  given: { type: Answer; answerOf: (field: F) => Answer },
): Set<string> {
  const answers = new Map<string, Answer>([["type", given.type]]);
  const shown = new Set<string>();
  for (const group of groups) {
    const open = matches(group.condition, answers);
    for (const field of group.fields) {
      if (!open || !matches(field.condition, answers)) continue;
      shown.add(field.id);
      if (field.code !== "type") {
        answers.set(field.code, given.answerOf(field));
      }
    }
  }
  return shown;
}
