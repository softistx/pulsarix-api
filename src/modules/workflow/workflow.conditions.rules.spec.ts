import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { MovingIssue } from "../issues/public";
import {
  type ConditionFacts,
  conditionHolds,
  failedConditions,
} from "./workflow.conditions.rules";
import type { ConditionDocument } from "./workflow.model";

const empty = {
  type: "task",
  priority: "none",
  labelIds: [],
  description: "  ",
} as unknown as MovingIssue;
const full = {
  ...empty,
  assigneeId: "someone",
  dueDate: new Date(),
  startDate: new Date(),
  priority: "high",
  points: 3,
  description: "why",
  labelIds: [new ObjectId()],
  fieldValues: { f1: "value" },
} as unknown as MovingIssue;
const custom = { id: "f1", name: "Cause", types: [], archivedAt: null };

const facts = (more: Partial<ConditionFacts> = {}): ConditionFacts => ({
  issue: empty,
  fields: [custom],
  openChildren: false,
  role: null,
  ...more,
});
const required = (field: string): ConditionDocument => ({
  kind: "requiredField",
  field,
  roles: null,
});
const fields = [
  "assigneeId",
  "dueDate",
  "startDate",
  "priority",
  "points",
  "description",
  "labelIds",
  "fields.f1",
];

describe("requiredField", () => {
  test("blocks an empty field and passes a filled one", () => {
    for (const field of fields) {
      const condition = required(field);
      expect([field, conditionHolds(condition, facts())]).toEqual([
        field,
        false,
      ]);
      expect([
        field,
        conditionHolds(condition, facts({ issue: full })),
      ]).toEqual([field, true]);
    }
  });

  test("holds where nobody could fill the field", () => {
    const holds = (field: string, more: Partial<ConditionFacts>) =>
      conditionHolds(required(field), facts(more));
    expect(holds("fields.gone", {})).toBe(true);
    expect(
      holds("fields.f1", {
        fields: [{ ...custom, archivedAt: new Date() }],
      }),
    ).toBe(true);
    expect(
      holds("fields.f1", { fields: [{ ...custom, types: ["bug"] }] }),
    ).toBe(true);
    expect(holds("points", { issue: { ...empty, type: "epic" } })).toBe(true);
  });
});

describe("childrenDone and role", () => {
  const children: ConditionDocument = {
    kind: "childrenDone",
    field: null,
    roles: null,
  };
  const admins: ConditionDocument = {
    kind: "role",
    field: null,
    roles: ["admin"],
  };

  test("block and pass", () => {
    expect(conditionHolds(children, facts({ openChildren: true }))).toBe(false);
    expect(conditionHolds(children, facts())).toBe(true);
    expect(conditionHolds(admins, facts({ role: "admin" }))).toBe(true);
    expect(conditionHolds(admins, facts({ role: "member" }))).toBe(false);
    expect(conditionHolds(admins, facts())).toBe(false);
  });

  test("the failed ones keep their order", () => {
    expect(
      failedConditions([admins, children], facts({ openChildren: true })),
    ).toEqual([admins, children]);
  });
});
