import { describe, expect, test } from "bun:test";
import {
  billed,
  MakeIssue,
  MakeProject,
  Organisation,
  SetSettings,
  Settings,
} from "~/billing";
import { codeOf } from "~/http";
import { CreateLabel, UpdateLabel } from "~/projects";
import { type Entry, Log, MoveTime, tracked } from "~/time-entries";
import { Start, Stop, startedAgo } from "~/timers";

describe("the frozen rate", () => {
  test("is the member's, else the project's, else the organisation's", async () => {
    const {
      asOwner,
      asMember,
      member,
      issue,
      projectId,
      log,
      frozen,
      setProject,
    } = await billed();
    const none = await log(asMember, issue.id);
    expect(await frozen(none)).toEqual([null, null]);
    await asOwner.call(SetSettings, { input: { defaultHourlyRate: 100 } });
    const organisation = await log(asMember, issue.id);
    expect(await frozen(organisation)).toEqual([100, "EUR"]);
    await setProject(projectId, { hourlyRate: 200 });
    const project = await log(asMember, issue.id);
    expect(await frozen(project)).toEqual([200, "EUR"]);
    await setProject(projectId, {
      memberRates: [{ accountId: member.id, rate: 300 }],
    });
    // Logged by the owner for the member: the member's rate.
    const forThem = await log(asOwner, issue.id, { accountId: member.id });
    expect(await frozen(forThem)).toEqual([300, "EUR"]);
    const own = await log(asOwner, issue.id);
    expect(await frozen(own)).toEqual([200, "EUR"]);
    // Changing a rate leaves the entries written as they were.
    expect(await frozen(organisation)).toEqual([100, "EUR"]);
    await asMember.call(
      `mutation($id: ID!) { updateTimeEntry(id: $id, input: { durationSeconds: 900 }) { id } }`,
      { id: organisation.id },
    );
    expect(await frozen(organisation)).toEqual([100, "EUR"]);
  });

  test("is set on a timer stopped or switched", async () => {
    const { asOwner, asMember, organisation, member, issue, make, frozen } =
      await billed();
    await asOwner.call(SetSettings, { input: { defaultHourlyRate: 100 } });
    const other = await make();
    await asMember.call(Start, { issueId: issue.id });
    await startedAgo(organisation.id, member.id, 600);
    const { startTimer } = await asMember.call<{
      startTimer: { stopped: { entry: Entry } };
    }>(Start, { issueId: other });
    expect(await frozen(startTimer.stopped.entry)).toEqual([100, "EUR"]);
    await startedAgo(organisation.id, member.id, 600);
    const { stopTimer } = await asMember.call<{
      stopTimer: { entry: Entry };
    }>(Stop, {});
    expect(await frozen(stopTimer.entry)).toEqual([100, "EUR"]);
  });

  test("is resolved again only when the time changes project", async () => {
    const {
      asOwner,
      asMember,
      issue,
      make,
      log,
      frozen,
      setProject,
      projectId,
    } = await billed();
    await setProject(projectId, { hourlyRate: 100 });
    const entry = await log(asMember, issue.id);
    await setProject(projectId, { hourlyRate: 150 });
    const sibling = await make();
    await asOwner.call(MoveTime, { from: issue.id, to: sibling });
    expect(await frozen(entry)).toEqual([100, "EUR"]);
    const { createProject } = await asOwner.call<{
      createProject: { id: string };
    }>(MakeProject, { input: { key: "XYZ", name: "Other" } });
    await setProject(createProject.id, { hourlyRate: 700 });
    const { createIssue } = await asOwner.call<{
      createIssue: { id: string };
    }>(MakeIssue, { input: { projectId: createProject.id, title: "There" } });
    await asOwner.call(MoveTime, { from: sibling, to: createIssue.id });
    expect(await frozen(entry)).toEqual([700, "EUR"]);
  });

  test("locks the currency, and is not set while billing is off", async () => {
    const { asOwner, asMember, issue, log, frozen } = await billed();
    await asOwner.call(SetSettings, { input: { currency: "USD" } });
    await asOwner.call(SetSettings, { input: { defaultHourlyRate: 100 } });
    await log(asMember, issue.id);
    const locked = await asOwner.attempt(SetSettings, {
      input: { currency: "EUR", defaultHourlyRate: 5 },
    });
    expect(codeOf(locked)).toBe("organisations.errors.currency-locked");
    await asOwner.call(SetSettings, { input: { currency: "USD" } });
    expect(await asOwner.call<unknown>(Settings)).toEqual({
      billingSettings: { currency: "USD", defaultHourlyRate: 100 },
    });
    await asOwner.call(Organisation, { input: { billing: false } });
    const off = await asMember.call<{ logTime: Entry }>(Log, {
      issueId: issue.id,
      input: { date: "2026-01-05", durationSeconds: 600 },
    });
    expect(await frozen(off.logTime)).toEqual([null, null]);
  });
});

describe("billable labels", () => {
  test("are set, changed and unset", async () => {
    const { asOwner, projectId } = await tracked();
    const create = CreateLabel.replace("name colour", "name colour billable");
    const update = UpdateLabel.replace("name colour", "name colour billable");
    const { createLabel } = await asOwner.call<{
      createLabel: { id: string; billable: boolean | null };
    }>(create, {
      input: { projectId, name: "Paid", colour: "#112233", billable: true },
    });
    expect(createLabel.billable).toBe(true);
    const set = async (input: Record<string, unknown>) =>
      (
        await asOwner.call<{ updateLabel: { billable: boolean | null } }>(
          update,
          { id: createLabel.id, input, projectId },
        )
      ).updateLabel.billable;
    expect(await set({ billable: false })).toBe(false);
    expect(await set({ name: "Still not" })).toBe(false);
    expect(await set({ billable: null })).toBeNull();
  });
});
