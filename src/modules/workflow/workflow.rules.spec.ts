import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import {
  applicable,
  governing,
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
  transitions: [
    { id: new ObjectId(), from: a, to: b, conditions: [], effects: [] },
  ],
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

  test("takes the conditions and effects of its input", () => {
    const condition = {
      kind: "childrenDone" as const,
      field: null,
      roles: null,
    };
    const [kept] = keptTransitions(
      { transitions: [{ from: A, to: B }] },
      bug.transitions,
      [{ conditions: [condition], effects: [] }],
    );
    expect(kept?.conditions).toEqual([condition]);
  });
});

describe("governing", () => {
  const transition = (from: ObjectId | null, to: ObjectId) => ({
    id: new ObjectId(),
    from,
    to,
    conditions: [],
    effects: [],
  });
  const any = transition(null, b);
  const exact = transition(a, b);
  const flow = { type: null, statusIds: [], transitions: [any, exact] };

  test("is the exact move's, else the one from any status", () => {
    expect(governing(flow, A, B)).toBe(exact);
    expect(governing(flow, C, B)).toBe(any);
  });

  test("is none for a reorder, no match and no workflow", () => {
    expect(governing(flow, B, B)).toBeNull();
    expect(governing(flow, A, C)).toBeNull();
    expect(governing(null, A, B)).toBeNull();
  });

  test("is none when leaving a status outside the workflow", () => {
    const typed = { ...bug, transitions: [any] };
    expect(governing(typed, C, B)).toBeNull();
    expect(governing(typed, A, B)).toBe(any);
  });
});
