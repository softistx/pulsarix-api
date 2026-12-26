import { describe, expect, test } from "bun:test";
import {
  type Answer,
  answered,
  type Condition,
  matches,
  type Rule,
  shownQuestions,
} from "./conditions.rules";

const only = (operator: Rule["operator"], ...values: string[]): Condition => ({
  match: "all",
  rules: [{ question: "q", operator, values }],
});
const held = (condition: Condition, answer: Answer) =>
  matches(condition, new Map([["q", answer]]));

describe("answered", () => {
  test("a blank string, an empty list and no number are no answer", () => {
    for (const none of [null, undefined, "", "  ", [], Number.NaN]) {
      expect(answered(none)).toBe(false);
    }
    for (const some of [0, "a", ["a"]]) expect(answered(some)).toBe(true);
  });
});

describe("matches", () => {
  test("without an answer only empty holds", () => {
    expect(held(only("empty"), "")).toBe(true);
    expect(held(only("filled"), "")).toBe(false);
    expect(held(only("notIn", "a"), [])).toBe(false);
    expect(held(only("in", "a"), undefined)).toBe(false);
    expect(held(only("lessThan", "3"), null)).toBe(false);
  });

  test("in takes any chosen value, notIn none of them", () => {
    expect(held(only("in", "a"), ["b", "a"])).toBe(true);
    expect(held(only("notIn", "a"), ["b", "a"])).toBe(false);
    expect(held(only("notIn", "a"), ["b"])).toBe(true);
  });

  test("compares numbers and dates strictly", () => {
    expect(held(only("greaterThan", "9"), 10)).toBe(true);
    expect(held(only("greaterThan", "10"), 10)).toBe(false);
    expect(held(only("lessThan", "2026-01-02"), "2026-01-01")).toBe(true);
    expect(held(only("greaterThan", "2026-01-01"), "2026-01-01T10:00Z")).toBe(
      false,
    );
  });

  test("joins the rules by all or any, and holds with none", () => {
    const rules = [
      ...only("in", "a").rules,
      { question: "r", operator: "filled" as const, values: [] },
    ];
    const answers = new Map<string, Answer>([["q", "a"]]);
    expect(matches({ match: "all", rules }, answers)).toBe(false);
    expect(matches({ match: "any", rules }, answers)).toBe(true);
    expect(matches({ match: "any", rules: [] }, answers)).toBe(true);
    expect(matches(null, answers)).toBe(true);
  });
});

describe("shownQuestions", () => {
  const question = (code: string, condition: Condition | null = null) => ({
    id: code,
    code,
    condition,
  });
  const on = (name: string, operator: Rule["operator"]): Condition => ({
    match: "all",
    rules: [{ question: name, operator, values: [] }],
  });

  test("a hidden question is unanswered for those below", () => {
    const groups = [
      {
        fields: [
          question("a", on("missing", "filled")),
          question("b", on("a", "filled")),
          question("c", on("a", "empty")),
        ],
      },
      { condition: on("b", "filled"), fields: [question("d")] },
    ];
    const shown = shownQuestions(groups, { type: null, answerOf: () => "x" });
    expect([...shown]).toEqual(["c"]);
  });

  test("the type is known wherever its question sits", () => {
    const bug: Condition = {
      match: "all",
      rules: [{ question: "type", operator: "in", values: ["bug"] }],
    };
    const groups = [{ fields: [question("steps", bug), question("type")] }];
    const shown = shownQuestions(groups, {
      type: ["bug"],
      answerOf: () => null,
    });
    expect([...shown]).toEqual(["steps", "type"]);
  });
});
