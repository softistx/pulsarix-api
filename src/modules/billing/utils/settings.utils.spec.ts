import { describe, expect, test } from "bun:test";
import { projectSettingsChanges, projectSettingsView } from "./settings.utils";

describe("projectSettingsView", () => {
  test("answers the defaults without a document", () => {
    expect(projectSettingsView("p", null)).toEqual({
      projectId: "p",
      billable: false,
      hourlyRate: null,
      memberRates: [],
      roundingMinutes: 0,
      customer: null,
    });
  });
});

describe("projectSettingsChanges", () => {
  test("keeps what is left out and clears a null rate", () => {
    expect(projectSettingsChanges({})).toEqual({});
    expect(projectSettingsChanges({ hourlyRate: null })).toEqual({
      hourlyRate: null,
    });
    expect(
      projectSettingsChanges({ billable: false, roundingMinutes: 15 }),
    ).toEqual({ billable: false, roundingMinutes: 15 });
  });
});
