import { describe, expect, test } from "bun:test";
import { authApp, ownerWithOrganisation } from "~/auth";
import { codeOf } from "~/http";

const kit = authApp();

const CreateProject = `mutation($input: CreateProjectInput!) {
  createProject(input: $input) { id }
}`;
const Create = `mutation($input: CreateIssueInput!) {
  createIssue(input: $input) { id estimateHours }
}`;
const Update = `mutation($id: ID!, $input: UpdateIssueInput!, $projectId: ID!) {
  updateIssue(id: $id, input: $input, projectId: $projectId) { estimateHours }
}`;

interface Estimated {
  id: string;
  estimateHours: number | null;
}

describe("the estimate", () => {
  test("is set on create, changed and cleared on update, and bounded", async () => {
    const { owner, organisation } = await ownerWithOrganisation(kit);
    const client = kit.client(owner.token, { organisation: organisation.id });
    const { createProject: project } = await client.call<{
      createProject: { id: string };
    }>(CreateProject, { input: { key: "EST", name: "Estimated" } });
    const make = async (extra: Record<string, unknown> = {}) =>
      (
        await client.call<{ createIssue: Estimated }>(Create, {
          input: { projectId: project.id, title: "Sized", ...extra },
        })
      ).createIssue;
    const issue = await make({ estimateHours: 2.5 });
    expect(issue.estimateHours).toBe(2.5);
    const change = (estimateHours: number | null) => ({
      id: issue.id,
      projectId: project.id,
      input: { estimateHours },
    });
    const set = await client.call<{ updateIssue: Estimated }>(
      Update,
      change(8),
    );
    expect(set.updateIssue.estimateHours).toBe(8);
    const cleared = await client.call<{ updateIssue: Estimated }>(
      Update,
      change(null),
    );
    expect(cleared.updateIssue.estimateHours).toBeNull();
    const refused = await client.attempt(Update, change(-1));
    expect(codeOf(refused)).toBe("validation.errors.invalid-input");
    expect((await make()).estimateHours).toBeNull();
  });
});
