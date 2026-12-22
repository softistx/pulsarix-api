import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { CustomFieldDocument, FieldKind } from "./fields.model";
import {
  appliesTo,
  MAX_TEXT,
  parsedValue,
  readableValue,
  shownValues,
} from "./fields.values.rules";

const [a, b] = [new ObjectId(), new ObjectId()];

const field = (
  kind: FieldKind,
  more: Partial<CustomFieldDocument> = {},
): CustomFieldDocument =>
  ({
    _id: new ObjectId(),
    kind,
    types: [],
    order: 0,
    archivedAt: null,
    options: [
      { id: a, label: "A", colour: "#000000" },
      { id: b, label: "B", colour: "#000000" },
    ],
    ...more,
  }) as CustomFieldDocument;

describe("custom field values", () => {
  test("a value is the one member of the field's kind", () => {
    const invalid = { problem: "value-invalid" } as const;
    expect(parsedValue(field("text"), { text: " x " })).toEqual({
      value: "x",
    });
    expect(parsedValue(field("text"), { text: "  " })).toEqual({ value: null });
    expect(parsedValue(field("text"), null)).toEqual({ value: null });
    expect(
      parsedValue(field("text"), { text: "x".repeat(MAX_TEXT + 1) }),
    ).toEqual(invalid);
    expect(parsedValue(field("text"), { number: 1 })).toEqual(invalid);
    expect(parsedValue(field("number"), { number: Number.NaN })).toEqual(
      invalid,
    );
    expect(parsedValue(field("date"), { date: new Date("no") })).toEqual(
      invalid,
    );
    expect(parsedValue(field("person"), { personId: "" })).toEqual(invalid);
    expect(
      parsedValue(field("multiChoice"), {
        optionIds: [b.toHexString(), a.toHexString(), b.toHexString()],
      }),
    ).toEqual({ value: [a.toHexString(), b.toHexString()] });
    expect(
      parsedValue(field("singleChoice"), {
        optionIds: [new ObjectId().toHexString()],
      }),
    ).toEqual({ problem: "option-not-found" });
  });

  test("only the fields of the type show, removed options left out", () => {
    const bugs = field("text", { types: ["bug"] });
    const choice = field("singleChoice", { order: 1 });
    const values = {
      [bugs._id.toHexString()]: "x",
      [choice._id.toHexString()]: [new ObjectId().toHexString()],
    };
    expect(appliesTo(bugs, "task")).toBe(false);
    expect(shownValues([bugs, choice], values, "task")).toEqual([]);
    expect(shownValues([bugs, choice], values, "bug")).toMatchObject([
      { text: "x" },
    ]);
  });

  test("a value reads as words", () => {
    const multi = field("multiChoice");
    expect(readableValue(multi, [a.toHexString(), b.toHexString()])).toBe(
      "A, B",
    );
    expect(readableValue(multi, null)).toBeNull();
    expect(readableValue(field("number"), 3)).toBe("3");
    expect(readableValue(field("date"), new Date(0))).toBe(
      "1970-01-01T00:00:00.000Z",
    );
  });
});
