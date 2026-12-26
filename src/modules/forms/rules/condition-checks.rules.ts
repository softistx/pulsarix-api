import type { FieldIssue } from "../../../core/shared/errors";
import { isChoice } from "../../fields/public";
import type { FormCondition, FormDefinition, FormField } from "../models";

// What a condition must be to be saved (malformed ones are refused), and what
// is wrong with what it names (kept in the draft, refused at publication).

export const MAX_RULES = 10;
const MAX_VALUES = 50;
const MAX_VALUE = 100;

type Rule = FormCondition["rules"][number];
type Family = "choice" | "number" | "date" | "text";

const OPERATORS: Record<Family, readonly Rule["operator"][]> = {
  choice: ["in", "notIn"],
  number: ["greaterThan", "lessThan"],
  date: ["greaterThan", "lessThan"],
  text: ["filled", "empty"],
};

const PRESET_VALUES: Partial<Record<FormField["source"], string[]>> = {
  type: ["bug", "question", "suggestion"],
  impact: ["blocking", "annoying", "minor"],
};

function familyOf(field: FormField): Family {
  if (field.source === "type" || field.source === "impact") return "choice";
  if (field.source !== "custom" || !field.kind) return "text";
  if (isChoice(field.kind)) return "choice";
  return field.kind === "number" || field.kind === "date" ? field.kind : "text";
}

const isNumber = (value: string) => /^-?\d{1,15}(\.\d{1,10})?$/.test(value);
const isDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  new Date(`${value}T00:00:00Z`).toJSON()?.startsWith(value) === true;

// A group or a question with its place: `position` counts the questions above.
interface Item {
  path: string;
  groupId: string | null;
  fieldId: string | null;
  position: number;
  condition: FormCondition | null;
}

function placed(definition: FormDefinition) {
  const items: Item[] = [];
  const questions = new Map<string, { field: FormField; position: number }>();
  let position = 0;
  for (const group of definition.groups) {
    const { id: groupId, condition } = group;
    const path = `groups.${groupId}`;
    items.push({ path, groupId, fieldId: null, position, condition });
    for (const field of group.fields) {
      items.push({
        path: `fields.${field.id}`,
        groupId: null,
        fieldId: field.id,
        position,
        condition: field.condition,
      });
      questions.set(field.code, { field, position });
      position += 1;
    }
  }
  return { items, questions };
}

// The values an operator takes; `family` is unknown when the question is.
function valuesFit(rule: Rule, family: Family | undefined): boolean {
  const { operator, values } = rule;
  if (operator === "filled" || operator === "empty") return values.length === 0;
  if (values.some((value) => !value || value.length > MAX_VALUE)) return false;
  if (operator === "in" || operator === "notIn") {
    return values.length > 0 && values.length <= MAX_VALUES;
  }
  const [bound, ...more] = values;
  if (bound === undefined || more.length > 0) return false;
  if (family === "number") return isNumber(bound);
  if (family === "date") return isDate(bound);
  return isNumber(bound) || isDate(bound);
}

// The refusals of the conditions a save sent (`sent`: their items' paths).
export function conditionIssues(
  definition: FormDefinition,
  sent: ReadonlySet<string>,
): FieldIssue[] {
  const { items, questions } = placed(definition);
  return items.flatMap(({ path, condition, fieldId, groupId }) => {
    if (!condition || !sent.has(path)) return [];
    const at = `${path}.condition`;
    const id = (fieldId ?? groupId) as string;
    if (condition.rules.length > MAX_RULES) {
      const params = { max: MAX_RULES, id };
      return [{ path: at, code: "validation.errors.too-long", params }];
    }
    return condition.rules.flatMap((rule, n): FieldIssue[] => {
      const target = questions.get(rule.question)?.field;
      const family =
        rule.question === "type" ? "choice" : target && familyOf(target);
      const refused = (code: FieldIssue["code"]) => [
        { path: `${at}.rules.${n}`, code, params: { id } },
      ];
      if (family && !OPERATORS[family].includes(rule.operator)) {
        return refused("forms.errors.condition-operator");
      }
      return valuesFit(rule, family)
        ? []
        : refused("validation.errors.invalid");
    });
  });
}

export type ConditionReason =
  | "missingQuestion"
  | "lowerQuestion"
  | "missingOption"
  | "wrongOperator"
  | "noTypeQuestion";

export interface ConditionProblem {
  groupId: string | null;
  fieldId: string | null;
  rule: number;
  reason: ConditionReason;
}

function missingOption(rule: Rule, field: FormField | undefined): boolean {
  if (rule.operator !== "in" && rule.operator !== "notIn") return false;
  const codes =
    PRESET_VALUES[field?.source ?? "type"] ??
    field?.options.map((option) => option.code) ??
    [];
  return rule.values.some((value) => !codes.includes(value));
}

// `type` is the request's own: read wherever its question sits, which the
// reporter must see.
function reasonOf(
  rule: Rule,
  item: Item,
  questions: ReturnType<typeof placed>["questions"],
): ConditionReason | null {
  const target = questions.get(rule.question);
  if (rule.question === "type") {
    if (!target || target.field.hidden) return "noTypeQuestion";
  } else if (!target) return "missingQuestion";
  else if (target.position >= item.position) return "lowerQuestion";
  const family = familyOf(target.field);
  const fits =
    OPERATORS[family].includes(rule.operator) && valuesFit(rule, family);
  if (!fits) return "wrongOperator";
  return missingOption(rule, target.field) ? "missingOption" : null;
}

export function conditionProblems(
  definition: FormDefinition,
): ConditionProblem[] {
  const { items, questions } = placed(definition);
  return items.flatMap((item) =>
    (item.condition?.rules ?? []).flatMap((rule, n) => {
      const reason = reasonOf(rule, item, questions);
      const { groupId, fieldId } = item;
      return reason ? [{ groupId, fieldId, rule: n, reason }] : [];
    }),
  );
}

// The problems as publication refuses them.
export function brokenConditionIssues(
  definition: FormDefinition,
): FieldIssue[] {
  const issues = conditionProblems(definition).map((problem): FieldIssue => {
    const { groupId, fieldId, rule, reason } = problem;
    const path = fieldId ? `fields.${fieldId}` : `groups.${groupId}`;
    const id = (fieldId ?? groupId) as string;
    return reason === "noTypeQuestion"
      ? {
          path: `${path}.condition`,
          code: "forms.errors.type-field-required",
          params: { id },
        }
      : {
          path: `${path}.condition.rules.${rule}`,
          code: "forms.errors.condition-broken",
          params: { id, reason },
        };
  });
  return [...new Map(issues.map((one) => [one.path, one])).values()];
}
