import { describe, expect, test } from "bun:test";
import type { Condition, Trigger } from "./automations.model";
import {
  conditionsHold,
  kindsOf,
  outcomeOf,
  triggerMatches,
} from "./automations.rules";

const change = (
  field: string,
  from: string | null = null,
  to: string | null = null,
) => ({
  field,
  from,
  to,
});

const on = (kind: Trigger["kind"], more: Partial<Trigger> = {}): Trigger => ({
  kind,
  fromStatusId: null,
  toStatusId: null,
  field: null,
  ...more,
});

describe("triggers", () => {
  test("comments, deletions and rank changes set off nothing", () => {
    expect(kindsOf({ verb: "commented", changes: [] })).toEqual([]);
    expect(kindsOf({ verb: "deleted", changes: [] })).toEqual([]);
    expect(kindsOf({ verb: "moved", changes: [change("rank")] })).toEqual([]);
  });

  test("a move to another status is a status change alone", () => {
    const event = {
      verb: "moved" as const,
      changes: [change("statusId", "a", "b"), change("rank")],
    };
    expect(kindsOf(event)).toEqual(["statusChanged"]);
    expect(triggerMatches(on("statusChanged"), event)).toBe(true);
    const narrowed = on("statusChanged", { fromStatusId: "b" });
    expect(triggerMatches(narrowed, event)).toBe(false);
  });

  test("fieldChanged watches one built-in or custom field", () => {
    const event = {
      verb: "updated" as const,
      changes: [change("fields.f1", null, "x")],
    };
    const watches = (field: string) =>
      triggerMatches(on("fieldChanged", { field }), event);
    expect(watches("fields.f1")).toBe(true);
    expect(watches("fields.f2")).toBe(false);
    expect(watches("priority")).toBe(false);
  });
});

describe("conditions", () => {
  const issue = { type: "bug", priority: "high", labelIds: ["a"] };
  const holds = (
    kind: Condition["kind"],
    operator: Condition["operator"],
    ...values: string[]
  ) => conditionsHold([{ kind, operator, values }], issue);

  test.each([
    ["type", "bug", "task"],
    ["priority", "high", "low"],
    ["label", "a", "b"],
  ] as const)("is, isNot and anyOf on %s", (kind, own, other) => {
    expect(holds(kind, "is", own)).toBe(true);
    expect(holds(kind, "is", other)).toBe(false);
    expect(holds(kind, "isNot", own)).toBe(false);
    expect(holds(kind, "isNot", other)).toBe(true);
    expect(holds(kind, "anyOf", other, own)).toBe(true);
    expect(holds(kind, "anyOf", other)).toBe(false);
  });
});

test("one failed step fails the run, only skips skip it", () => {
  expect(outcomeOf([{ outcome: "done" }, { outcome: "failed" }])).toBe(
    "failed",
  );
  expect(outcomeOf([{ outcome: "skipped" }])).toBe("skipped");
  expect(outcomeOf([{ outcome: "done" }, { outcome: "skipped" }])).toBe("done");
});
