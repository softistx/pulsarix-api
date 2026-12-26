import { describe, expect, test } from "bun:test";
import type { FormCondition, FormDefinition, FormField } from "../models";
import {
  brokenConditionIssues,
  conditionIssues,
  conditionProblems,
} from "./condition-checks.rules";
import { custom, group, predefined } from "./preset-fields.rules";

type Rule = FormCondition["rules"][number];
const rule = (
  question: string,
  operator: Rule["operator"],
  ...values: string[]
): Rule => ({ question, operator, values });
const when = (...rules: Rule[]): FormCondition => ({ match: "all", rules });
const definition = (...fields: FormField[]): FormDefinition => ({
  title: [],
  intro: [],
  thanks: [],
  groups: [group("main", fields)],
});
const asked = (condition: FormCondition) =>
  custom("q", [], { code: "q", condition });
const age = custom("age", [], { code: "age", kind: "number" });
const day = custom("day", [], { code: "day", kind: "date" });
const env = custom("env", [], {
  code: "env",
  kind: "singleChoice",
  options: [{ id: "p", code: "prod", label: "P", colour: "#000000" }],
});
const sent = new Set(["fields.q"]);
const refusals = (condition: FormCondition) =>
  conditionIssues(definition(age, day, env, asked(condition)), sent).map(
    (one) => one.code,
  );

describe("conditionIssues", () => {
  test("refuses an operator or a value that does not fit", () => {
    expect(refusals(when(rule("age", "in", "1")))).toEqual([
      "forms.errors.condition-operator",
    ]);
    expect(refusals(when(rule("age", "greaterThan", "many")))).toEqual([
      "validation.errors.invalid",
    ]);
    expect(refusals(when(rule("day", "lessThan", "2026-02-30")))).toEqual([
      "validation.errors.invalid",
    ]);
    expect(refusals(when(rule("env", "filled", "x")))).toEqual([
      "forms.errors.condition-operator",
    ]);
    expect(refusals(when(rule("env", "in")))).toEqual([
      "validation.errors.invalid",
    ]);
    expect(refusals(when(rule("day", "lessThan", "2026-02-28")))).toEqual([]);
  });

  test("caps the rules, and reads only what was sent", () => {
    const many = Array.from({ length: 11 }, () => rule("env", "filled"));
    expect(refusals(when(...many))).toEqual(["validation.errors.too-long"]);
    const wrong = definition(age, asked(when(rule("age", "in", "1"))));
    expect(conditionIssues(wrong, new Set())).toEqual([]);
  });
});

describe("conditionProblems", () => {
  test("names what a rule cannot use", () => {
    const after = custom("z", [], { code: "z" });
    const problems = conditionProblems(
      definition(
        env,
        asked(
          when(
            rule("gone", "filled"),
            rule("z", "filled"),
            rule("env", "in", "none"),
            rule("env", "greaterThan", "1"),
            rule("type", "in", "bug"),
          ),
        ),
        after,
      ),
    );
    expect(problems.map((one) => one.reason)).toEqual([
      "missingQuestion",
      "lowerQuestion",
      "missingOption",
      "wrongOperator",
      "noTypeQuestion",
    ]);
  });

  test("lets the type sit below, and publication refuses the rest", () => {
    const bug = asked(when(rule("type", "in", "bug")));
    expect(
      conditionProblems(definition(bug, predefined("type", { code: "type" }))),
    ).toEqual([]);
    const gone = asked(when(rule("gone", "filled")));
    expect(brokenConditionIssues(definition(gone))).toEqual([
      {
        path: "fields.q.condition.rules.0",
        code: "forms.errors.condition-broken",
        params: { id: "q", reason: "missingQuestion" },
      },
    ]);
    expect(brokenConditionIssues(definition(bug))[0]?.code).toBe(
      "forms.errors.type-field-required",
    );
  });
});
