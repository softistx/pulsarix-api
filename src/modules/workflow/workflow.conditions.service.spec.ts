import { describe, expect, test } from "bun:test";
import { memberWith } from "~/auth";
import { stubQueue } from "~/automations";
import { failure, Offered, required, setup } from "~/conditions";
import { ArchiveField, CreateField, SetFields } from "~/fields";
import { codeOf, http } from "~/http";
import { kit, Move } from "~/issues";

const Bulk = `mutation($ids: [ID!]!, $input: BulkUpdateIssueInput!, $projectId: ID!) {
  updateIssues(ids: $ids, input: $input, projectId: $projectId) {
    updated { id } failures { id code }
  }
}`;
describe("a required field", () => {
  test("blocks the move until filled, in the request's language", async () => {
    const t = await setup();
    await t.guard(t.done, required("assigneeId"));
    const issue = await t.make("A");
    expect(await t.blocked(issue.key, t.done)).toEqual(["requiredField"]);
    const refused = await t.move(issue.id, t.done);
    expect(codeOf(refused)).toBe(failure);
    expect(refused.errors?.[0]?.message).toContain('"assignee" must be filled');
    const french = await http(kit, t.owner.token, {
      organisation: t.organisation.id,
      language: "fr",
    }).attempt(Move, {
      id: issue.id,
      statusId: t.done,
      projectId: t.projectId,
    });
    expect(french.errors?.[0]?.message).toContain(
      "le champ « responsable » doit être renseigné",
    );
    expect((await t.read(issue.key)).statusId).toBe(t.backlog);

    const filled = await t.make("B", { assigneeId: t.owner.id });
    expect(await t.blocked(filled.key, t.done)).toEqual([]);
    expect((await t.move(filled.id, t.done)).errors).toBeUndefined();
  });

  test("names a custom field, and lets an archived one go", async () => {
    const t = await setup();
    const { createCustomField: field } = await t.asOwner.call<{
      createCustomField: { id: string };
    }>(CreateField, {
      input: { projectId: t.projectId, name: "Cause", kind: "text" },
    });
    await t.guard(t.done, required(`fields.${field.id}`));
    const issue = await t.make("A");
    const refused = await t.move(issue.id, t.done);
    expect(refused.errors?.[0]?.message).toContain('"Cause"');
    await t.asOwner.call(SetFields, {
      issueId: issue.id,
      values: [{ fieldId: field.id, value: { text: "found" } }],
      projectId: t.projectId,
    });
    expect((await t.move(issue.id, t.done)).errors).toBeUndefined();

    const other = await t.make("B");
    await t.asOwner.call(ArchiveField, {
      id: field.id,
      projectId: t.projectId,
    });
    expect((await t.move(other.id, t.done)).errors).toBeUndefined();
  });

  test("is judged on the issue as a bulk patch leaves it", async () => {
    const t = await setup();
    await t.guard(t.done, required("assigneeId"));
    const alone = await t.make("A");
    const together = await t.make("B");
    const bulk = async (id: string, input: object) =>
      (
        await t.asOwner.call<{
          updateIssues: {
            updated: { id: string }[];
            failures: { code: string }[];
          };
        }>(Bulk, { ids: [id], input, projectId: t.projectId })
      ).updateIssues;
    const refused = await bulk(alone.id, {
      statusId: t.done,
      priority: "urgent",
    });
    expect(refused.failures).toMatchObject([{ code: failure }]);
    expect((await t.read(alone.key)).statusId).toBe(t.backlog);
    const passed = await bulk(together.id, {
      statusId: t.done,
      assigneeId: t.owner.id,
    });
    expect(passed.failures).toEqual([]);
    expect(await t.read(together.key)).toEqual({
      statusId: t.done,
      assigneeId: t.owner.id,
    });
  });
});

describe("children done", () => {
  test("blocks while a child is open, and holds without any", async () => {
    const t = await setup();
    await t.guard(t.done, { childrenDone: true });
    const parent = await t.make("Parent", { type: "story" });
    const child = await t.make("Child", {
      type: "subTask",
      parentId: parent.id,
    });
    expect(await t.blocked(parent.key, t.done)).toEqual(["childrenDone"]);
    expect(codeOf(await t.move(parent.id, t.done))).toBe(failure);
    expect((await t.move(child.id, t.done)).errors).toBeUndefined();
    expect(await t.blocked(parent.key, t.done)).toEqual([]);
    expect((await t.move(parent.id, t.done)).errors).toBeUndefined();
  });
});

describe("a role", () => {
  test("lets only the listed roles move", async () => {
    const t = await setup();
    await t.guard(t.done, { role: { roles: ["owner", "owner"] } });
    const issue = await t.make("A");
    const member = await memberWith(
      kit,
      t.organisation.id,
      t.owner.token,
      "member",
    );
    const asMember = kit.client(member.token, {
      organisation: t.organisation.id,
    });
    const variables = { id: issue.id, statusId: t.done };
    const refused = await asMember.attempt(Move, {
      ...variables,
      projectId: t.projectId,
    });
    expect(codeOf(refused)).toBe(failure);
    const offered = await asMember.call<{
      issue: { transitions: { blockedBy: { roles: string[] }[] }[] };
    }>(Offered, { key: issue.key });
    expect(offered.issue.transitions.flatMap((m) => m.blockedBy)).toMatchObject(
      [{ roles: ["owner"] }],
    );
    expect((await t.move(issue.id, t.done)).errors).toBeUndefined();
  });

  test("refuses an automation, whose run logs it", async () => {
    const queue = stubQueue();
    try {
      const t = await setup();
      await t.guard(t.done, { role: { roles: ["owner"] } });
      const { createAutomationRule: rule } = await t.asOwner.call<{
        createAutomationRule: { id: string };
      }>(
        `mutation($input: CreateAutomationRuleInput!) {
          createAutomationRule(input: $input) { id }
        }`,
        {
          input: {
            projectId: t.projectId,
            name: "Close",
            trigger: { issueCreated: true },
            actions: [{ move: { statusId: t.done } }],
          },
        },
      );
      const issue = await t.make("A");
      await queue.drain();
      expect((await t.read(issue.key)).statusId).toBe(t.backlog);
      const { automationRuns } = await t.asOwner.call<{
        automationRuns: { nodes: { outcome: string; error: string }[] };
      }>(
        `query($ruleId: ID!, $projectId: ID!) {
          automationRuns(ruleId: $ruleId, projectId: $projectId) {
            nodes { outcome error }
          }
        }`,
        { ruleId: rule.id, projectId: t.projectId },
      );
      expect(automationRuns.nodes).toEqual([
        { outcome: "failed", error: failure },
      ]);
    } finally {
      queue.restore();
    }
  });
});
