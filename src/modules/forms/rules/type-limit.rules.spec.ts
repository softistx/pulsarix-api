import { describe, expect, test } from "bun:test";
import type { FormCondition } from "../models";
import { mergedCondition, onlyTypes, typesOf } from "./type-limit.rules";

const other = { question: "a", operator: "filled" as const, values: [] };
const mixed: FormCondition = {
  match: "all",
  rules: [{ question: "type", operator: "in", values: ["bug"] }, other],
};

describe("typesOf", () => {
  test("reads a limit on the type alone", () => {
    expect(typesOf(onlyTypes(["bug"]))).toEqual(["bug"]);
    expect(
      typesOf({
        match: "all",
        rules: [{ question: "type", operator: "notIn", values: ["bug"] }],
      }),
    ).toEqual(["question", "suggestion"]);
  });

  test("is empty, every type, when another question counts", () => {
    expect(typesOf(mixed)).toEqual([]);
    expect(typesOf(null)).toEqual([]);
    expect(onlyTypes([])).toBeNull();
  });
});

describe("mergedCondition", () => {
  test("a condition wins, null or no rules clear it", () => {
    expect(mergedCondition({ condition: null }, mixed)).toBeNull();
    expect(
      mergedCondition({ condition: { match: "any", rules: [] } }, mixed),
    ).toBeNull();
    expect(
      mergedCondition(
        {
          condition: {
            match: "any",
            rules: [{ question: " a ", operator: "in", values: [" x", "x"] }],
          },
          types: ["bug"],
        },
        mixed,
      ),
    ).toEqual({
      match: "any",
      rules: [{ question: "a", operator: "in", values: ["x"] }],
    });
  });

  test("an older client that leaves both out keeps the stored one", () => {
    expect(mergedCondition({}, mixed)).toBe(mixed);
    expect(mergedCondition({ types: [] }, mixed)).toBe(mixed);
  });

  test("changed types replace the limit and keep the other rules", () => {
    expect(mergedCondition({ types: ["question"] }, mixed)).toEqual({
      match: "all",
      rules: [
        { question: "type", operator: "in", values: ["question"] },
        other,
      ],
    });
    expect(mergedCondition({ types: [] }, onlyTypes(["bug"]))).toBeNull();
    const any: FormCondition = { ...mixed, match: "any" };
    expect(mergedCondition({ types: ["question"] }, any)).toBe(any);
  });
});
