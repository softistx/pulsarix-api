import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { FormDefinition, FormField } from "../models";
import { mappingHolds, mappingsOf, questionsOf } from "./links.rules";

const question = (
  id: string,
  kind: FormField["kind"],
  options: string[] = [],
) =>
  ({
    id,
    source: "custom",
    kind,
    options: options.map((o) => ({ id: o, label: o, colour: "#000000" })),
  }) as FormField;

const red = new ObjectId();
const team = {
  _id: new ObjectId(),
  kind: "singleChoice" as const,
  options: [{ id: red, label: "Red", colour: "#ff0000" }],
  archivedAt: null,
};
const count = {
  _id: new ObjectId(),
  kind: "number" as const,
  options: [],
  archivedAt: null,
};
const questions = [
  question("team", "singleChoice", ["r"]),
  question("count", "number"),
];
const pair = { optionId: "r", fieldOptionId: red.toHexString() };

describe("the mappings of a link", () => {
  test("stores each question once with its field and option pairs", () => {
    const { mappings, issues } = mappingsOf(
      [
        {
          questionId: "team",
          customFieldId: team._id.toHexString(),
          options: [pair],
        },
        { questionId: "count", customFieldId: count._id.toHexString() },
      ],
      questions,
      [team, count],
    );
    expect(issues).toEqual([]);
    expect(mappings.map((m) => [m.questionId, m.options.length])).toEqual([
      ["team", 1],
      ["count", 0],
    ]);
  });

  test("names every wrong one", () => {
    const at = (questionId: string, field: typeof team | typeof count) => ({
      questionId,
      customFieldId: field._id.toHexString(),
    });
    const { issues } = mappingsOf(
      [
        at("gone", team),
        at("team", count),
        { ...at("team", team), options: [{ ...pair, optionId: "other" }] },
        at("count", count),
        at("count", team),
      ],
      questions,
      [team, count],
    );
    expect(issues.map((i) => i.path)).toEqual([
      "mappings.0.questionId",
      "mappings.1.customFieldId",
      "mappings.2.options",
      "mappings.4.questionId",
    ]);
  });

  test("holds only while the question and a field of its kind are there", () => {
    const mapping = {
      questionId: "team",
      customFieldId: team._id,
      options: [],
    };
    expect(mappingHolds(mapping, questions, [team])).toBe(true);
    expect(mappingHolds(mapping, [], [team])).toBe(false);
    expect(mappingHolds(mapping, questions, [])).toBe(false);
    expect(
      mappingHolds(mapping, questions, [{ ...team, archivedAt: new Date() }]),
    ).toBe(false);
    expect(mappingHolds(mapping, [question("team", "text")], [team])).toBe(
      false,
    );
  });

  test("reads the published questions before the draft's", () => {
    const definition = (kind: FormField["kind"]) =>
      ({ groups: [{ fields: [question("q", kind)] }] }) as FormDefinition;
    expect(
      questionsOf(definition("text"), null, definition("date")).map(
        (q) => q.kind,
      ),
    ).toEqual(["text", "date"]);
  });
});
