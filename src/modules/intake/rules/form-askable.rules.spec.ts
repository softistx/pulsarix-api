import { describe, expect, test } from "bun:test";
import type { FormField } from "../../forms/public";
import { askable, keptChoices } from "./form-askable.rules";

const field = (patch: Partial<FormField>) =>
  ({ choices: [], kind: null, options: [], ...patch }) as FormField;

describe("what the widget can ask", () => {
  test("keeps every choice when none is listed, and only known ones", () => {
    const all = keptChoices(field({ source: "type" }), "type");
    expect(all.length).toBeGreaterThan(1);
    const some = field({ choices: [{ id: "gone", labels: [] }] });
    expect(keptChoices(some, "type")).toEqual([]);
    expect(askable({ ...some, source: "type" })).toBe(false);
  });

  test("asks a custom question that has a kind the widget draws", () => {
    const custom = (patch: Partial<FormField>) =>
      askable(field({ source: "custom", ...patch }));
    expect(custom({ kind: "text" })).toBe(true);
    expect(custom({})).toBe(false);
    expect(custom({ kind: "person" })).toBe(false);
    expect(custom({ kind: "multiChoice" })).toBe(false);
    const options = [{ id: "a", code: "a", label: "A", colour: "#000000" }];
    expect(custom({ kind: "multiChoice", options })).toBe(true);
  });
});
