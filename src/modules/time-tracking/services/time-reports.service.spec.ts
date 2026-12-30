import { describe, expect, test } from "bun:test";
import { codeOf } from "~/http";
import { tracked } from "~/time-entries";
import {
  Csv,
  List,
  type Page,
  Summary,
  type SummaryData,
  Week,
  type WeekData,
} from "~/time-reports";

const Archive = `mutation($id: ID!) { archiveProject(id: $id) { id } }`;
const RemoveMember = `mutation($id: ID!) { removeMember(id: $id) }`;
const CreateLabel = `mutation($input: CreateLabelInput!) {
  createLabel(input: $input) { id }
}`;
const reads: [string, Record<string, unknown>][] = [
  [List, {}],
  [Summary, {}],
  [Week, { date: "2026-01-01" }],
  [Csv, {}],
];

describe("who reads logged time", () => {
  test("only time:manage sees another member's entries", async () => {
    const { asMember, asAdmin, asViewer, member, admin, issue, log } =
      await tracked();
    const mine = await log(asMember, issue.id);
    const theirs = await log(asAdmin, issue.id);
    const own = await asMember.call<Page>(List);
    expect(own.timeEntries.nodes.map((entry) => entry.id)).toEqual([mine.id]);
    const all = await asAdmin.call<Page>(List);
    expect(all.timeEntries.nodes.map((entry) => entry.id).sort()).toEqual(
      [mine.id, theirs.id].sort(),
    );
    for (const operation of [List, Summary, Csv]) {
      const refused = await asMember.attempt(operation, {
        filter: { accountIds: [member.id, admin.id] },
      });
      expect(codeOf(refused)).toBe("auth.errors.forbidden");
    }
    const named = await asMember.call<SummaryData>(Summary, {
      filter: { accountIds: [member.id] },
    });
    expect(named.timeSummary.totalEntries).toBe(1);
    // A viewer logs nothing and reads their own nothing.
    const none = await asViewer.call<Page>(List);
    expect(none.timeEntries.nodes).toEqual([]);
  });

  test("nothing is read while the organisation does not track time", async () => {
    const { asOwner } = await tracked(false);
    for (const [operation, variables] of reads) {
      const refused = await asOwner.attempt(operation, variables);
      expect(codeOf(refused)).toBe("time-tracking.errors.disabled");
    }
  });

  test("the entries of an archived project and a departed member stay", async () => {
    const { asOwner, asMember, member, projectId, issue, log } =
      await tracked();
    const entry = await log(asMember, issue.id);
    await asOwner.call(RemoveMember, { id: member.id });
    await asOwner.call(Archive, { id: projectId });
    const found = await asOwner.call<Page>(List, {
      filter: { accountIds: [member.id], projectIds: [projectId] },
    });
    expect(found.timeEntries.nodes.map((node) => node.id)).toEqual([entry.id]);
  });
});

describe("the list and the totals", () => {
  test("pages newest day first, and filters by day and label", async () => {
    const { asOwner, projectId, issue, make, log } = await tracked();
    const { createLabel } = await asOwner.call<{
      createLabel: { id: string };
    }>(CreateLabel, {
      input: { projectId, name: "Billable", colour: "#336699" },
    });
    const labelled = await make({ labelIds: [createLabel.id] });
    const old = await log(asOwner, issue.id, { date: "2025-12-30" });
    const middle = await log(asOwner, labelled, { date: "2025-12-31" });
    const latest = await log(asOwner, issue.id, { date: "2026-01-02" });
    const first = await asOwner.call<Page>(List, { first: 2 });
    expect(first.timeEntries.nodes.map((node) => node.id)).toEqual([
      latest.id,
      middle.id,
    ]);
    expect(first.timeEntries.hasNextPage).toBe(true);
    const second = await asOwner.call<Page>(List, {
      first: 2,
      after: first.timeEntries.endCursor,
    });
    expect(second.timeEntries.nodes.map((node) => node.id)).toEqual([old.id]);
    const days = await asOwner.call<Page>(List, {
      filter: { from: "2025-12-31", to: "2025-12-31" },
    });
    expect(days.timeEntries.nodes.map((node) => node.id)).toEqual([middle.id]);
    const byLabel = await asOwner.call<Page>(List, {
      filter: { labelIds: [createLabel.id] },
    });
    expect(byLabel.timeEntries.nodes.map((node) => node.id)).toEqual([
      middle.id,
    ]);
    const byTicket = await asOwner.call<Page>(List, {
      filter: { issueIds: [issue.id] },
    });
    expect(byTicket.timeEntries.nodes.map((node) => node.id)).toEqual([
      latest.id,
      old.id,
    ]);
    const neither = await asOwner.call<Page>(List, {
      filter: { issueIds: [issue.id], labelIds: [createLabel.id] },
    });
    expect(neither.timeEntries.nodes).toEqual([]);
    const backwards = await asOwner.attempt(List, {
      filter: { from: "2026-01-02", to: "2026-01-01" },
    });
    expect(codeOf(backwards)).toBe("validation.errors.invalid-input");
    const tooMany = await asOwner.attempt(List, { first: 101 });
    expect(tooMany.errors).toBeDefined();
  });

  test("sums by ticket, the longest first", async () => {
    const { asOwner, issue, make, log } = await tracked();
    const other = await make();
    await log(asOwner, issue.id, { durationSeconds: 600 });
    await log(asOwner, other, { durationSeconds: 900 });
    await log(asOwner, other, { durationSeconds: 60 });
    const { timeSummary } = await asOwner.call<SummaryData>(Summary);
    expect(timeSummary).toMatchObject({
      totalSeconds: 1560,
      totalEntries: 3,
      ticketCount: 2,
      truncated: false,
    });
    expect(timeSummary.rows.map((row) => [row.issueId, row.seconds])).toEqual([
      [other, 960],
      [issue.id, 600],
    ]);
    expect(timeSummary.rows[0]?.issue?.key).toBeTruthy();
  });
});

describe("my week", () => {
  test("runs Monday to Sunday over a year change, with last week's tickets", async () => {
    const { asOwner, asMember, issue, make, log } = await tracked();
    const lastWeek = await make();
    await log(asMember, lastWeek, { date: "2025-12-28" });
    const monday = await log(asMember, issue.id, { date: "2025-12-29" });
    await log(asMember, issue.id, { date: "2025-12-29" });
    await log(asMember, issue.id, { date: "2026-01-04" });
    await log(asMember, issue.id, { date: "2026-01-05" });
    await log(asOwner, issue.id, { date: "2025-12-30" });
    const { myWeek } = await asMember.call<WeekData>(Week, {
      date: "2026-01-01",
    });
    expect(myWeek).toMatchObject({
      from: "2025-12-29",
      to: "2026-01-04",
      totalSeconds: 1800,
    });
    expect(myWeek.days.map((day) => day.seconds)).toEqual([
      1200, 0, 0, 0, 0, 0, 600,
    ]);
    expect(myWeek.rows).toHaveLength(1);
    expect(myWeek.rows[0]?.days[0]?.entries).toHaveLength(2);
    expect(myWeek.rows[0]?.days[0]?.entries[0]).toMatchObject({
      id: monday.id,
      version: monday.version,
    });
    expect(myWeek.suggestions).toEqual([{ issueId: lastWeek }]);
  });
});
