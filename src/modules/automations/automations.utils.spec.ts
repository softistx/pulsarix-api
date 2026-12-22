import { describe, expect, test } from "bun:test";
import { action } from "./automations.model";
import { actionView } from "./automations.utils";

describe("actionView", () => {
  test("an action without a custom value shows none", () => {
    const stored = action.parse({ kind: "comment", body: "hi" });
    expect(actionView(stored).customValue).toBeNull();
  });

  test("a custom value carries every member", () => {
    const stored = action.parse({
      kind: "setField",
      customKind: "number",
      custom: { fieldId: "f", value: { number: 3 } },
    });
    expect(actionView(stored).customValue).toEqual({
      fieldId: "f",
      kind: "number",
      text: null,
      number: 3,
      date: null,
      optionIds: null,
      personId: null,
    });
  });
});
