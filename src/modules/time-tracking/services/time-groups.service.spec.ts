import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { ObjectId } from "mongodb";
import { authApp, ownerWithOrganisation } from "~/auth";
import { codeOf } from "~/http";
import { Enable, tracked } from "~/time-entries";
import { Groups, type GroupsData } from "~/time-reports";
import { tenancy } from "../../../config/db";

const CreateProject = `mutation($input: CreateProjectInput!) {
  createProject(input: $input) { id }
}`;
const CreateIssue = `mutation($input: CreateIssueInput!) {
  createIssue(input: $input) { id }
}`;
const RemoveMember = `mutation($id: ID!) { removeMember(id: $id) }`;

type Client = Awaited<ReturnType<typeof tracked>>["asOwner"];

// A second project of the organisation, with one ticket.
async function elsewhere(client: Client) {
  const { createProject } = await client.call<{
    createProject: { id: string };
  }>(CreateProject, { input: { key: "XYZ", name: "Other" } });
  const { createIssue } = await client.call<{ createIssue: { id: string } }>(
    CreateIssue,
    { input: { projectId: createProject.id, title: "Elsewhere" } },
  );
  return { projectId: createProject.id, issueId: createIssue.id };
}

const summed = (data: GroupsData) =>
  data.timeSummaryGroups.groups.reduce((sum, group) => sum + group.seconds, 0);

describe("the totals by person and by project", () => {
  test("by person: longest first, rows within, a ticket counted once", async () => {
    const { asOwner, asMember, owner, member, issue, make, log } =
      await tracked();
    const other = await make();
    await log(asOwner, issue.id, { durationSeconds: 600 });
    await log(asMember, issue.id, { durationSeconds: 300 });
    await log(asMember, other, { durationSeconds: 900 });
    await log(asMember, other, { durationSeconds: 60 });
    const data = await asOwner.call<GroupsData>(Groups, { groupBy: "person" });
    const { groups, ...totals } = data.timeSummaryGroups;
    expect(totals).toEqual({
      totalSeconds: 1860,
      totalEntries: 4,
      ticketCount: 2,
      truncated: false,
    });
    expect(summed(data)).toBe(totals.totalSeconds);
    expect(groups.map((g) => [g.groupId, g.person?.id, g.project])).toEqual([
      [member.id, member.id, null],
      [owner.id, owner.id, null],
    ]);
    expect(groups[0]).toMatchObject({
      seconds: 1260,
      entries: 3,
      ticketCount: 2,
      truncated: false,
    });
    const rows = groups[0]?.rows ?? [];
    expect(rows.map((r) => [r.issueId, r.seconds, r.entries])).toEqual([
      [other, 960, 2],
      [issue.id, 300, 1],
    ]);
    expect(rows[0]?.issue?.key).toBeTruthy();
  });

  test("by project, and someone or something gone keeps its group", async () => {
    const { asOwner, asMember, member, organisation, projectId, issue, log } =
      await tracked();
    const far = await elsewhere(asOwner);
    await log(asMember, issue.id, { durationSeconds: 600 });
    await log(asOwner, far.issueId, { durationSeconds: 900 });
    const byProject = await asOwner.call<GroupsData>(Groups, {
      groupBy: "project",
    });
    expect(
      byProject.timeSummaryGroups.groups.map((g) => [
        g.project?.id,
        g.person,
        g.seconds,
      ]),
    ).toEqual([
      [far.projectId, null, 900],
      [projectId, null, 600],
    ]);
    await asOwner.call(RemoveMember, { id: member.id });
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    await db
      .collection("projects")
      .deleteOne({ _id: new ObjectId(far.projectId) });
    const people = await asOwner.call<GroupsData>(Groups, {
      groupBy: "person",
    });
    expect(people.timeSummaryGroups.groups[1]).toMatchObject({
      groupId: member.id,
      person: null,
      seconds: 600,
    });
    const projects = await asOwner.call<GroupsData>(Groups, {
      groupBy: "project",
    });
    expect(projects.timeSummaryGroups.groups[0]).toMatchObject({
      groupId: far.projectId,
      project: null,
      seconds: 900,
    });
  });

  test("500 rows are shared out, and the groups stay exact", async () => {
    const { asOwner, asMember, organisation, member, issue, log } =
      await tracked();
    await log(asOwner, issue.id, { durationSeconds: 60 });
    await log(asMember, issue.id, { durationSeconds: 86_400 });
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    const entries = db.collection("timeEntries");
    const written = await entries.findOne({ accountId: member.id });
    await entries.insertMany(
      Array.from({ length: 500 }, () => ({
        ...written,
        _id: new ObjectId(),
        issueId: new ObjectId(),
        idempotencyKey: new ObjectId().toHexString(),
        durationSeconds: 120,
      })),
    );
    const data = await asOwner.call<GroupsData>(Groups, { groupBy: "person" });
    const [most, least] = data.timeSummaryGroups.groups;
    expect(most).toMatchObject({
      seconds: 86_400 + 500 * 120,
      ticketCount: 501,
      truncated: true,
    });
    expect(most?.rows).toHaveLength(499);
    // The smaller group still lists its ticket.
    expect(least).toMatchObject({ seconds: 60, truncated: false });
    expect(least?.rows).toHaveLength(1);
    expect(data.timeSummaryGroups.truncated).toBe(true);
    expect(data.timeSummaryGroups.ticketCount).toBe(501);
    expect(summed(data)).toBe(data.timeSummaryGroups.totalSeconds);
  });
});

describe("who reads the grouped time", () => {
  test("without time:manage, only their own time and projects", async () => {
    const t = await tracked();
    const { asOwner, asMember, asViewer, member, owner, projectId } = t;
    const far = await elsewhere(asOwner);
    await t.log(asMember, t.issue.id);
    await t.log(asOwner, far.issueId);
    for (const groupBy of ["person", "project"]) {
      const own = await asMember.call<GroupsData>(Groups, { groupBy });
      expect(own.timeSummaryGroups.totalEntries).toBe(1);
      expect(own.timeSummaryGroups.groups.map((g) => g.groupId)).toEqual([
        groupBy === "person" ? member.id : projectId,
      ]);
      const asked = await asMember.call<GroupsData>(Groups, {
        groupBy,
        filter: { projectIds: [far.projectId] },
      });
      expect(asked.timeSummaryGroups.groups).toEqual([]);
      const refused = await asMember.attempt(Groups, {
        groupBy,
        filter: { accountIds: [owner.id] },
      });
      expect(codeOf(refused)).toBe("auth.errors.forbidden");
      const none = await asViewer.call<GroupsData>(Groups, { groupBy });
      expect(none.timeSummaryGroups.groups).toEqual([]);
    }
  });

  test("another organisation reads none of it, and none while off", async () => {
    const kit = authApp();
    const { asOwner, issue, owner, projectId, log } = await tracked();
    await log(asOwner, issue.id);
    const other = await ownerWithOrganisation(kit);
    const theirs = kit.client(other.owner.token, {
      organisation: other.organisation.id,
    });
    const off = await theirs.attempt(Groups, { groupBy: "person" });
    expect(codeOf(off)).toBe("time-tracking.errors.disabled");
    await theirs.call(Enable, { on: true });
    for (const groupBy of ["person", "project"]) {
      const data = await theirs.call<GroupsData>(Groups, {
        groupBy,
        filter: { accountIds: [owner.id], projectIds: [projectId] },
      });
      expect(data.timeSummaryGroups).toMatchObject({
        groups: [],
        totalSeconds: 0,
        ticketCount: 0,
      });
    }
  });
});
