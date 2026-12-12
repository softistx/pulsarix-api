import { describe, expect, test } from "bun:test";
import type { PublicState } from "../../projects/public";
import {
  currentHandler,
  type JournalRow,
  type ReplayReport,
  replayEvents,
} from "./request-events.rules";

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 10, minute));
const report = (extra: Partial<ReplayReport> = {}): ReplayReport => ({
  state: "accepted",
  decidedAt: at(0),
  linkedAt: null,
  closedAt: null,
  resolvedByReporterAt: null,
  reopenedAt: null,
  declineReason: null,
  ...extra,
});
const states = new Map<string, PublicState>([
  ["todo", "received"],
  ["doing", "inProgress"],
  ["done", "resolved"],
]);
const assign = (issueId: string, minute: number, to: string | null) =>
  ({
    issueId,
    at: at(minute),
    changes: [{ field: "assigneeId", from: null, to }],
  }) satisfies JournalRow;
const move = (issueId: string, minute: number, to: string) =>
  ({
    issueId,
    at: at(minute),
    changes: [{ field: "statusId", from: null, to }],
  }) satisfies JournalRow;

describe("replayEvents", () => {
  test("accepted with nobody assigned: the organisation handles it", () => {
    expect(replayEvents(report(), [move("i", 0, "todo")], states)).toEqual([
      { kind: "handled", at: at(0), accountId: null },
    ]);
  });

  test("an assignee set with the acceptance is the first handler", () => {
    const rows = [assign("i", 0, "ada"), move("i", 0, "todo")];
    expect(replayEvents(report(), rows, states)).toEqual([
      { kind: "handled", at: at(0), accountId: "ada" },
    ]);
  });

  test("tells a new handler, the states and the reporter's own marks, oldest first", () => {
    const rows = [
      move("i", 0, "todo"),
      assign("i", 5, "ada"),
      move("i", 6, "doing"),
      assign("i", 7, "ada"),
      assign("i", 8, "bob"),
      move("i", 20, "done"),
    ];
    const events = replayEvents(
      report({ resolvedByReporterAt: at(30), reopenedAt: at(40) }),
      rows,
      states,
    );
    expect(events.map((e) => [e.kind, e.at.getUTCMinutes()])).toEqual([
      ["handled", 0],
      ["handled", 5],
      ["state", 6],
      ["handled", 8],
      ["state", 20],
      ["state", 30],
      ["state", 40],
    ]);
    expect(
      events.filter((e) => e.kind === "state").map((e) => e.state),
    ).toEqual(["IN_PROGRESS", "RESOLVED", "RESOLVED", "REOPENED"]);
  });

  test("a declined request has its reason and no handler", () => {
    expect(
      replayEvents(
        report({ state: "declined", declineReason: "Not a bug" }),
        [],
        states,
      ),
    ).toEqual([
      { kind: "state", at: at(0), state: "DECLINED", reason: "Not a bug" },
    ]);
  });

  test("a closed request ends with closed", () => {
    const events = replayEvents(
      report({ state: "closed", closedAt: at(50) }),
      [],
      states,
    );
    expect(events.at(-1)).toMatchObject({ state: "CLOSED" });
  });

  test("a request never decided has no events", () => {
    expect(
      replayEvents(report({ state: "new", decidedAt: null }), [], states),
    ).toEqual([]);
  });
});

describe("currentHandler", () => {
  test("is the most recently assigned of the issues that still have an assignee", () => {
    const rows = [assign("a", 1, "ada"), assign("b", 2, "bob")];
    expect(
      currentHandler(
        new Map([
          ["a", "ada"],
          ["b", "bob"],
        ]),
        rows,
      ),
    ).toBe("bob");
    expect(
      currentHandler(
        new Map([
          ["a", "ada"],
          ["b", null],
        ]),
        rows,
      ),
    ).toBe("ada");
    expect(currentHandler(new Map([["a", null]]), rows)).toBeNull();
  });
});
