import { describe, expect, test } from "bun:test";
import {
  billable,
  Customers,
  january,
  MakeIssue,
  MakeProject,
  Preview,
  SetSettings,
} from "~/billing";
import { codeOf } from "~/http";
import { Archive, CreateLabel } from "~/projects";

describe("the customers", () => {
  test("are one per id, or per name without regard to case and accents", async () => {
    const { asOwner, projectId, setProject } = await billable({
      customer: { name: "Société Générale" },
    });
    const other = async (key: string, customer: Record<string, unknown>) => {
      const { createProject } = await asOwner.call<{
        createProject: { id: string };
      }>(MakeProject, { input: { key, name: key } });
      await setProject(createProject.id, { customer });
    };
    await other("TWO", { name: "  societe generale " });
    await other("THREE", { id: "c-1", name: "Zed" });
    await other("FOUR", { id: "c-1", name: "Zed Ltd" });
    const { billingCustomers } = await asOwner.call<{
      billingCustomers: { id: string | null; name: string }[];
    }>(Customers);
    expect(billingCustomers).toHaveLength(2);
    expect(billingCustomers.map(({ id }) => id).sort()).toEqual(["c-1", null]);
    await setProject(projectId, { customer: null });
    const after = await asOwner.call<{ billingCustomers: unknown[] }>(
      Customers,
    );
    expect(after.billingCustomers).toHaveLength(2);
  });

  test("need a name", async () => {
    const { asOwner, projectId } = await billable();
    const refused = await asOwner.attempt(
      `mutation($id: ID!) { updateProjectBillingSettings(projectId: $id, input: { customer: { name: "  " } }) { billable } }`,
      { id: projectId },
    );
    expect(codeOf(refused)).toBe("validation.errors.invalid-input");
  });
});

describe("the preview", () => {
  test("rounds each ticket and rate up once, and adds the lines up", async () => {
    const {
      asOwner,
      projectId,
      member,
      issue,
      make,
      logOn,
      preview,
      setProject,
    } = await billable({ roundingMinutes: 15, hourlyRate: 1000 });
    const other = await make();
    await logOn(issue.id, 420);
    await logOn(issue.id, 420, "2026-01-31");
    await setProject(projectId, {
      memberRates: [{ accountId: member.id, rate: 1001 }],
    });
    await logOn(issue.id, 600);
    await logOn(other, 60);
    // Outside the period.
    await logOn(other, 600, "2026-02-01");
    const found = await preview();
    expect(
      found.lines.map((line) => [
        line.issueId,
        line.seconds,
        line.billedSeconds,
        line.rate,
        line.amount,
      ]),
    ).toEqual([
      [issue.id, 600, 900, 1001, 250],
      [issue.id, 840, 900, 1000, 250],
      [other, 60, 900, 1001, 250],
    ]);
    expect([found.seconds, found.billedSeconds, found.amount]).toEqual([
      1500, 2700, 750,
    ]);
    expect(found.statement.fileName).toBe("billing-2026-01-01-2026-01-31.csv");
    expect(found.statement.content).toContain('"10.01"');
    const excluded = await preview({
      ...january,
      excludedIssueIds: [issue.id],
    });
    expect(excluded.lines).toHaveLength(1);
    expect(
      (await asOwner.attempt(Preview, { input: january })).errors,
    ).toBeUndefined();
  });

  test("leaves out what labels or the project do not bill, archived projects included", async () => {
    const { asOwner, projectId, make, logOn, preview, setProject } =
      await billable();
    const label = async (name: string, billableLabel: boolean) =>
      (
        await asOwner.call<{ createLabel: { id: string } }>(CreateLabel, {
          input: {
            projectId,
            name,
            colour: "#112233",
            billable: billableLabel,
          },
        })
      ).createLabel.id;
    const yes = await label("Yes", true);
    const no = await label("No", false);
    const plain = await make();
    const both = await make({ labelIds: [yes, no] });
    const paid = await make({ labelIds: [yes] });
    for (const id of [plain, both, paid]) await logOn(id, 600);
    const ids = async () => (await preview()).lines.map((line) => line.issueId);
    expect((await ids()).sort()).toEqual([plain, paid].sort());
    await setProject(projectId, { billable: false });
    expect(await ids()).toEqual([paid]);
    await asOwner.call(Archive, { id: projectId });
    expect(await ids()).toEqual([paid]);
  });

  test("lists time with no rate apart, and a zero rate is a rate", async () => {
    const { asOwner, projectId, issue, logOn, preview, setProject } =
      await billable({ hourlyRate: null });
    await logOn(issue.id, 600);
    const none = await preview();
    expect(none.lines).toEqual([]);
    expect(none.unpriced.map((ticket) => ticket.seconds)).toEqual([600]);
    // The rate in force now prices an entry with no frozen one.
    await asOwner.call(SetSettings, { input: { defaultHourlyRate: 600 } });
    expect((await preview()).amount).toBe(100);
    await setProject(projectId, { hourlyRate: 0 });
    const free = await preview();
    expect([free.lines.length, free.unpriced.length, free.amount]).toEqual([
      1, 0, 0,
    ]);
  });

  test("refuses a bad period or customer, and anyone but owners and admins", async () => {
    const { asOwner, asAdmin, asMember, asViewer, projectId } =
      await billable();
    for (const input of [
      { ...january, from: "2026-02-01" },
      { ...january, from: "2024-01-01" },
      { ...january, customer: { name: " " } },
      { ...january, excludedIssueIds: ["nope"] },
    ]) {
      const bad = await asOwner.attempt(Preview, { input });
      expect(codeOf(bad)).toBe("validation.errors.invalid-input");
    }
    expect(
      (await asAdmin.attempt(Preview, { input: january })).errors,
    ).toBeUndefined();
    for (const client of [asMember, asViewer]) {
      for (const attempt of [
        await client.attempt(Preview, { input: january }),
        await client.attempt(Customers),
      ]) {
        expect(codeOf(attempt)).toBe("auth.errors.forbidden");
        expect(attempt.data ?? null).toBeNull();
      }
    }
    const { createIssue } = await asOwner.call<{
      createIssue: { id: string };
    }>(MakeIssue, { input: { projectId, title: "Still there" } });
    expect(createIssue.id).toBeString();
  });
});
