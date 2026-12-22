import { describe, expect, test } from "bun:test";
import {
  statusNotInWorkflow,
  transitionNotAllowed,
  workflowInvalid,
  workflowStale,
} from "./workflow.errors";

describe("workflow errors", () => {
  test("carry their code and params", () => {
    expect(workflowInvalid("statusIds").extensions?.["code"]).toBe(
      "workflow.errors.invalid",
    );
    expect(workflowStale().extensions?.["code"]).toBe(
      "workflow.errors.stale-version",
    );
    expect(statusNotInWorkflow("Done").extensions?.["code"]).toBe(
      "workflow.errors.status-not-in-workflow",
    );
    expect(transitionNotAllowed("To do", "Done").extensions).toMatchObject({
      code: "workflow.errors.transition-not-allowed",
      params: { from: "To do", to: "Done" },
    });
  });
});
