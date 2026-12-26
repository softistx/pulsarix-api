import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import {
  combineMapped,
  derivePublicState,
  isWaitingState,
} from "./client-state.rules";

describe("combineMapped", () => {
  test("nothing readable is null", () => {
    expect(combineMapped([])).toBeNull();
    expect(combineMapped([null])).toBeNull();
  });
  test("one issue maps to itself", () => {
    expect(combineMapped(["received"])).toBe("received");
    expect(combineMapped(["inProgress"])).toBe("inProgress");
    expect(combineMapped(["resolved"])).toBe("resolved");
    expect(combineMapped(["declined"])).toBe("declined");
  });
  test("any issue in progress is in progress", () => {
    expect(combineMapped(["inProgress", "resolved"])).toBe("inProgress");
    expect(combineMapped(["received", "inProgress"])).toBe("inProgress");
  });
  test("a resolved issue beside an unfinished one is not resolved yet", () => {
    expect(combineMapped(["resolved", "received"])).toBe("received");
  });
  test("resolved and declined together are resolved", () => {
    expect(combineMapped(["resolved", "declined"])).toBe("resolved");
    expect(combineMapped(["resolved", "resolved"])).toBe("resolved");
  });
  test("all declined is declined", () => {
    expect(combineMapped(["declined", "declined"])).toBe("declined");
  });
  test("an unreadable issue is ignored", () => {
    expect(combineMapped([null, "resolved"])).toBe("resolved");
  });
});

describe("isWaitingState", () => {
  test("resolved and declined do not wait", () => {
    expect(isWaitingState("received")).toBe(true);
    expect(isWaitingState("inProgress")).toBe(true);
    expect(isWaitingState("resolved")).toBe(false);
    expect(isWaitingState("declined")).toBe(false);
  });
});

describe("derivePublicState", () => {
  test("the order rule of plan §19", () => {
    const base = { state: "accepted" as const };
    const at = (n: number) => new Date(2026, 0, n);
    expect(derivePublicState({ state: "new" }, null)).toBe("received");
    expect(derivePublicState(base, "inProgress")).toBe("inProgress");
    expect(derivePublicState({ state: "declined" }, "resolved")).toBe(
      "declined",
    );
    expect(derivePublicState(base, "declined")).toBe("declined");
    const resolved = { ...base, resolvedByReporterAt: at(2) };
    expect(derivePublicState(resolved, "inProgress")).toBe("resolved");
    // Reopened: in progress until the issue's mapped state changes.
    const reopened = {
      ...resolved,
      reopenedAt: at(3),
      reopenedFrom: "received" as const,
    };
    expect(derivePublicState(reopened, "received")).toBe("inProgress");
    expect(derivePublicState(reopened, "resolved")).toBe("resolved");
    // Resolved again after the reopen.
    expect(
      derivePublicState(
        { ...reopened, resolvedByReporterAt: at(4) },
        "received",
      ),
    ).toBe("resolved");
    // Its issue was deleted: settled, not "received".
    expect(derivePublicState({ ...base, issueId: new ObjectId() }, null)).toBe(
      "resolved",
    );
    // Declined wins over a reporter's resolve.
    expect(derivePublicState(resolved, "declined")).toBe("declined");
  });
});

describe("derivePublicState without an issue", () => {
  const at = (n: number) => new Date(2026, 0, n);

  test("an accepted request is in progress, a closed one resolved", () => {
    expect(derivePublicState({ state: "accepted" }, null)).toBe("inProgress");
    expect(derivePublicState({ state: "closed" }, null)).toBe("resolved");
  });

  test("a reopened one is in progress until the team closes it again", () => {
    const reopened = {
      state: "accepted" as const,
      resolvedByReporterAt: at(1),
      reopenedAt: at(2),
      reopenedFrom: null,
    };
    expect(derivePublicState(reopened, null)).toBe("inProgress");
    expect(derivePublicState({ ...reopened, state: "closed" }, null)).toBe(
      "resolved",
    );
  });
});
