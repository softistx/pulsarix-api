import { describe, expect, test } from "bun:test";
import type { CustomFieldDocument } from "../../fields/public";
import type { FormField } from "../../forms/public";
import { askable, keptChoices } from "./form-askable.rules";

const field = (patch: Partial<FormField>) =>
  ({ choices: [], customFieldId: "a", ...patch }) as FormField;
const project = (patch: Partial<CustomFieldDocument>) =>
  new Map([["a", { options: [], ...patch } as CustomFieldDocument]]);

describe("what the widget can ask", () => {
  test("keeps every choice when none is listed, and only known ones", () => {
    const all = keptChoices(field({ source: "type" }), "type");
    expect(all.length).toBeGreaterThan(1);
    const some = field({ choices: [{ id: "gone", labels: [] }] });
    expect(keptChoices(some, "type")).toEqual([]);
    expect(askable({ ...some, source: "type" }, new Map())).toBe(false);
  });

  test("asks a custom field its project can still draw", () => {
    const custom = field({ source: "custom" });
    expect(askable(custom, project({ kind: "text" }))).toBe(true);
    expect(askable(custom, new Map())).toBe(false);
    expect(askable(custom, project({ kind: "person" }))).toBe(false);
    expect(askable(custom, project({ kind: "multiChoice" }))).toBe(false);
    const archived = project({ kind: "text", archivedAt: new Date() });
    expect(askable(custom, archived)).toBe(false);
  });
});
