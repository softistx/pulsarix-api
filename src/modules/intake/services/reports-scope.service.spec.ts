import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { codeOf } from "~/http";
import { intakeKit } from "~/intake";
import { IssueOf, reportOf, send } from "~/public-state";
import { One, Reply } from "~/requests-team";
import { tenancy } from "../../../config/db";
import { SYSTEM_ACTOR } from "../../../core/shared/actors";
import type { IntakeMongo } from "../intake.types";

const Accept = `mutation($id: ID!, $projectId: ID!) {
  acceptClientReport(id: $id, projectId: $projectId) { id state }
}`;
const DeclineIn = `mutation($id: ID!, $reason: String!, $projectId: ID!) {
  declineClientReport(id: $id, reason: $reason, projectId: $projectId) { id state }
}`;
const CreateIssues = `mutation($id: ID!, $issues: [NewIssueFromReportInput!]!, $projectId: ID!) {
  createIssuesFromClientReport(id: $id, issues: $issues, projectId: $projectId) { id state issueIds }
}`;
const ReplyIn = `mutation($id: ID!, $input: ReplyToClientReportInput!, $projectId: ID!) {
  replyToClientReport(id: $id, input: $input, projectId: $projectId) { id }
}`;
const OtherProject = `mutation {
  createProject(input: { key: "RSO", name: "Other" }) { id }
}`;

type Kit = Awaited<ReturnType<typeof intakeKit>>;

const coreErase = async (kit: Kit, id: string) => {
  const mongo = (await tenancy.databaseOf(kit.organisation.id)).as(
    SYSTEM_ACTOR,
  ) as unknown as IntakeMongo;
  await mongo.db.clientReports.update(new ObjectId(id), {
    erasedAt: new Date(),
  });
};

const threadOf = async (kit: Kit, id: string) =>
  (
    await kit.asOwner.call<{
      clientReport: { clientWaiting: boolean; thread: unknown[] };
    }>(One, { id })
  ).clientReport;

const issueCount = async (kit: Kit, projectId: string) =>
  (
    await kit.asOwner.call<{ issues: { nodes: unknown[] } }>(IssueOf, {
      id: projectId,
    })
  ).issues.nodes.length;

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
    const before = [
      await issueCount(kit, kit.project.id),
      await issueCount(kit, other),
    ];
    const refused = await kit.asOwner.attempt(CreateIssues, {
      id,
      issues,
      projectId: other,
    });
    expect(codeOf(refused)).toBe("intake.errors.wrong-project");
    expect((await reportOf(kit, id)).state).toBe("new");
    expect([
      await issueCount(kit, kit.project.id),
      await issueCount(kit, other),
    ]).toEqual(before);
    const own = await kit.asOwner.call<{
      createIssuesFromClientReport: { issueIds: string[] };
    }>(CreateIssues, { id, issues, projectId: kit.project.id });
    expect(own.createIssuesFromClientReport.issueIds).toHaveLength(1);
  });

  test("replyToClientReport refuses another project and writes no reply", async () => {
    const { kit, other, id } = await world();
    const input = { body: "Hello" };
    const before = await threadOf(kit, id);
    const refused = await kit.asOwner.attempt(ReplyIn, {
      id,
      input,
      projectId: other,
    });
    expect(codeOf(refused)).toBe("intake.errors.wrong-project");
    const after = await threadOf(kit, id);
    expect(after.thread).toHaveLength(before.thread.length);
    expect(after.clientWaiting).toBe(before.clientWaiting);
    const own = await kit.asOwner.attempt(ReplyIn, {
      id,
      input,
      projectId: kit.project.id,
    });
    expect(codeOf(own)).toBeUndefined();
    const bare = await kit.asOwner.attempt(Reply, {
      projectId: kit.project.id,
      id,
      input,
    });
    expect(codeOf(bare)).toBeUndefined();
  });

  test("an erased report answers 404 to a reply, whatever projectId is named", async () => {
    const { kit, other, id } = await world();
    await coreErase(kit, id);
    for (const projectId of [other, kit.project.id, undefined]) {
      const out = await kit.asOwner.attempt(ReplyIn, {
        id,
        input: { body: "Hello" },
        projectId,
      });
      expect(codeOf(out)).toBe("intake.errors.not-found");
    }
  });
});
