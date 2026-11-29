import { describe, expect, test } from "bun:test";
import { codeOf } from "~/http";
import { intakeKit } from "~/intake";
import { reportOf, send } from "~/public-state";
import { Reply } from "~/requests-team";

const Accept = `mutation($id: ID!, $projectId: ID) {
  acceptClientReport(id: $id, projectId: $projectId) { id state }
}`;
const DeclineIn = `mutation($id: ID!, $reason: String!, $projectId: ID) {
  declineClientReport(id: $id, reason: $reason, projectId: $projectId) { id state }
}`;
const CreateIssues = `mutation($id: ID!, $issues: [NewIssueFromReportInput!]!, $projectId: ID) {
  createIssuesFromClientReport(id: $id, issues: $issues, projectId: $projectId) { id state issueIds }
}`;
const ReplyIn = `mutation($id: ID!, $input: ReplyToClientReportInput!, $projectId: ID) {
  replyToClientReport(id: $id, input: $input, projectId: $projectId) { id }
}`;
const OtherProject = `mutation {
  createProject(input: { key: "RSO", name: "Other" }) { id }
}`;

async function world() {
  const kit = await intakeKit();
  const { createProject: other } = await kit.asOwner.call<{
    createProject: { id: string };
  }>(OtherProject);
  return { kit, other: other.id, id: await send(kit) };
}

describe("the project of the report decisions", () => {
  test("acceptClientReport refuses another project and keeps the report new", async () => {
    const { kit, other, id } = await world();
    const refused = await kit.asOwner.attempt(Accept, { id, projectId: other });
    expect(codeOf(refused)).toBe("intake.errors.wrong-project");
    expect((await reportOf(kit, id)).state).toBe("new");
    const own = await kit.asOwner.call<{
      acceptClientReport: { state: string };
    }>(Accept, { id, projectId: kit.project.id });
    expect(own.acceptClientReport.state).toBe("accepted");
  });

  test("declineClientReport refuses another project and keeps the report new", async () => {
    const { kit, other, id } = await world();
    const refused = await kit.asOwner.attempt(DeclineIn, {
      id,
      reason: "No",
      projectId: other,
    });
    expect(codeOf(refused)).toBe("intake.errors.wrong-project");
    expect((await reportOf(kit, id)).state).toBe("new");
    const own = await kit.asOwner.call<{
      declineClientReport: { state: string };
    }>(DeclineIn, { id, reason: "No", projectId: kit.project.id });
    expect(own.declineClientReport.state).toBe("declined");
  });

  test("createIssuesFromClientReport refuses another project and makes no issue", async () => {
    const { kit, other, id } = await world();
    const issues = [{ title: "One" }];
    const refused = await kit.asOwner.attempt(CreateIssues, {
      id,
      issues,
      projectId: other,
    });
    expect(codeOf(refused)).toBe("intake.errors.wrong-project");
    expect((await reportOf(kit, id)).state).toBe("new");
    const own = await kit.asOwner.call<{
      createIssuesFromClientReport: { issueIds: string[] };
    }>(CreateIssues, { id, issues, projectId: kit.project.id });
    expect(own.createIssuesFromClientReport.issueIds).toHaveLength(1);
  });

  test("replyToClientReport refuses another project and writes no reply", async () => {
    const { kit, other, id } = await world();
    const input = { body: "Hello" };
    const refused = await kit.asOwner.attempt(ReplyIn, {
      id,
      input,
      projectId: other,
    });
    expect(codeOf(refused)).toBe("intake.errors.wrong-project");
    const own = await kit.asOwner.attempt(ReplyIn, {
      id,
      input,
      projectId: kit.project.id,
    });
    expect(codeOf(own)).toBeUndefined();
    const bare = await kit.asOwner.attempt(Reply, { id, input });
    expect(codeOf(bare)).toBeUndefined();
  });
});
