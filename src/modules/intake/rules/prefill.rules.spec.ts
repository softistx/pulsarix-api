import { describe, expect, test } from "bun:test";
import type { ClientReportDocument } from "../models";
import { prefillOf } from "./prefill.rules";

const report = (over: object) => over as ClientReportDocument;

describe("prefillOf", () => {
  test("takes the priority from the impact and the type from the type", () => {
    expect(prefillOf(report({ impact: "blocking", type: "bug" }))).toEqual({
      priority: "high",
      priorityOrigin: "client",
      type: "bug",
    });
  });
  test("a report with neither is a task with no priority", () => {
    expect(prefillOf(report({}))).toEqual({ type: "task" });
  });
});
