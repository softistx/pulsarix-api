import type { FieldIssue } from "../../../core/shared/errors";
import { isChoice } from "../../fields/public";
import type {
  FormCondition,
  FormDefinition,
  FormField,
  FormGroup,
} from "../models";
import { blocksOf, orderOf } from "./blocks.rules";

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

// A group, a question or a block with its place: `position` counts the questions
// above. One of the three ids is set.
interface Item {
  path: string;
  groupId: string | null;
  fieldId: string | null;
  blockId: string | null;
  position: number;
  condition: FormCondition | null;
}

type Questions = Map<string, { field: FormField; position: number }>;

// The group's questions and blocks as they are displayed.
function displayed(group: FormGroup) {
  const byId = new Map(
    [...group.fields, ...blocksOf(group)].map((item) => [item.id, item]),
  );
  return orderOf(group).flatMap((id) => byId.get(id) ?? []);
}

function placed(definition: FormDefinition) {
  const items: Item[] = [];
  const questions: Questions = new Map();
  const blocks = new Set<string>();
  const none = { groupId: null, fieldId: null, blockId: null };
  let position = 0;
  for (const group of definition.groups) {
    const { id: groupId, condition } = group;
    const path = `groups.${groupId}`;
    items.push({ ...none, path, groupId, position, condition });
    for (const item of displayed(group)) {
      const { id, condition } = item;
      if ("source" in item) {
        const path = `fields.${id}`;
        items.push({ ...none, path, fieldId: id, position, condition });
        questions.set(item.code, { field: item, position });
        position += 1;
      } else {
        const path = `blocks.${id}`;
        items.push({ ...none, path, blockId: id, position, condition });
        blocks.add(id);
      }
    }
  }
  return { items, questions, blocks };
}

const idOf = ({ groupId, fieldId, blockId }: ConditionProblemPlace) =>
  (fieldId ?? blockId ?? groupId) as string;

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
  const { items, questions, blocks } = placed(definition);
  return items.flatMap((item) => {
    const { path, condition } = item;
    if (!condition || !sent.has(path)) return [];
    const at = `${path}.condition`;
    const id = idOf(item);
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
      // A block has no answer to read.
      if (!family && blocks.has(rule.question)) {
        return refused("forms.errors.condition-block");
      }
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

type ConditionProblemPlace = Pick<Item, "groupId" | "fieldId" | "blockId">;

export interface ConditionProblem extends ConditionProblemPlace {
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
  questions: Questions,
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
      const { groupId, fieldId, blockId } = item;
      return reason ? [{ groupId, fieldId, blockId, rule: n, reason }] : [];
    }),
  );
}

// The problems as publication refuses them.
export function brokenConditionIssues(
  definition: FormDefinition,
): FieldIssue[] {
  const issues = conditionProblems(definition).map((problem): FieldIssue => {
    const { groupId, fieldId, blockId, rule, reason } = problem;
    const block = blockId ? `blocks.${blockId}` : `groups.${groupId}`;
    const path = fieldId ? `fields.${fieldId}` : block;
    const id = idOf(problem);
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
