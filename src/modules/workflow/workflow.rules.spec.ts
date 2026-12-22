import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import {
  applicable,
  keptTransitions,
  refusedField,
  verdict,
} from "./workflow.rules";

const [a, b, c] = [new ObjectId(), new ObjectId(), new ObjectId()];
const [A, B, C] = [a, b, c].map((id) => id.toHexString()) as [
  string,
  string,
  string,
];
const own = { type: null, statusIds: [], transitions: [] };
const bug = {
  type: "bug" as const,
  statusIds: [a, b],
  transitions: [{ id: new ObjectId(), from: a, to: b }],
};

describe("applicable", () => {
  test("is the type's, else the project's, else none", () => {
    expect(applicable([own, bug], "bug")).toBe(bug);
    expect(applicable([own, bug], "task")).toBe(own);
    expect(applicable([bug], "task")).toBeNull();
  });
});

describe("verdict", () => {
  test("allows the same status, no workflow and no transitions", () => {
    expect(verdict(null, A, C)).toBe("allowed");
    expect(verdict(bug, C, C)).toBe("allowed");
    expect(verdict(own, A, C)).toBe("allowed");
  });

  test("binds the target and the transition", () => {
    expect(verdict(bug, A, B)).toBe("allowed");
    expect(verdict(bug, B, A)).toBe("transition-not-allowed");
    expect(verdict(bug, A, C)).toBe("status-not-in-workflow");
    expect(verdict(bug, C, A)).toBe("allowed");
  });
});

describe("refusedField", () => {
  const all = [A, B, C];

  test("accepts what holds", () => {
    expect(refusedField(null, {}, all)).toBeNull();
    expect(
      refusedField("bug", { statusIds: [A.toUpperCase()] }, all),
    ).toBeNull();
  });

  test("names the first field that does not", () => {
    expect(refusedField("bug", {}, all)).toBe("statusIds");
    expect(refusedField(null, { statusIds: [A] }, all)).toBe("statusIds");
    expect(refusedField("bug", { statusIds: [A, A] }, all)).toBe("statusIds");
    const transitions = [
      { from: A, to: B },
      { from: A, to: B },
    ];
    expect(refusedField(null, { transitions }, all)).toBe("transitions.1");
    expect(
      refusedField(
        "bug",
        { statusIds: [A], transitions: [{ from: B, to: A }] },
        all,
      ),
    ).toBe("transitions.0.from");
  });
});

describe("keptTransitions", () => {
  test("keeps the id of a transition that stays", () => {
    const [kept, added] = keptTransitions(
      { transitions: [{ from: A, to: B }, { to: C }] },
      bug.transitions,
    );
    expect(kept?.id).toBe(bug.transitions[0]?.id as ObjectId);
    expect(added?.from).toBeNull();
  });
});
