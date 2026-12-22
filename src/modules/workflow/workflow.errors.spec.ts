import { describe, expect, test } from "bun:test";
import {
  conditionFailed,
  conditionPhrase,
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

  test("word a failed condition in each language", () => {
    const none = { field: null, roles: null };
    const fields = [{ id: "f1", name: "Cause", types: [], archivedAt: null }];
    const required = (field: string) => ({
      ...none,
      kind: "requiredField" as const,
      field,
    });
    expect(conditionPhrase(required("assigneeId"), [], "fr")).toBe(
      "le champ « responsable » doit être renseigné",
    );
    expect(conditionPhrase(required("fields.f1"), fields, "en")).toBe(
      '"Cause" must be filled in',
    );
    expect(
      conditionPhrase({ ...none, kind: "childrenDone" }, [], "en"),
    ).toContain("sub-issue");
    expect(
      conditionPhrase(
        { ...none, kind: "role", roles: ["owner", "admin"] },
        [],
        "fr",
      ),
    ).toBe("seuls ces rôles le peuvent : propriétaire, administrateur");
    expect(conditionFailed("Done", "why").extensions).toMatchObject({
      code: "workflow.errors.condition-failed",
      params: { to: "Done", condition: "why" },
    });
  });
});
