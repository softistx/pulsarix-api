import { describe, expect, test } from "bun:test";
import { dayIn } from "@softistx/alxia";
import { codeOf } from "~/http";
import { Delete } from "~/issues";
import { Enable, Remove, tracked } from "~/time-entries";
import {
  Discard,
  Mine,
  type Running,
  Start,
  type Started,
  Stop,
  type Stopped,
  startedAgo,
  timersOn,
} from "~/timers";

const Archive = `mutation($id: ID!) { archiveProject(id: $id) { id } }`;

describe("running timer", () => {
  test("starts, reads and stops into an entry dated the start day", async () => {
    const { asMember, asOwner, member, organisation, issue } = await tracked();
    const zone = "Pacific/Kiritimati";
    await asOwner.call(
      `mutation { updateOrganisation(input: { timeZone: "${zone}" }) { id } }`,
    );
    const { startTimer } = await asMember.call<Started>(Start, {
      issueId: issue.id,
    });
    expect(startTimer.stopped).toBeNull();
    const startedAt = await startedAgo(organisation.id, member.id, 7200);
    const { myTimer } = await asMember.call<Running>(Mine);
    expect(myTimer).toMatchObject({
      issueId: issue.id,
      issue: { id: issue.id },
    });
    const { stopTimer } = await asMember.call<{ stopTimer: Stopped }>(Stop, {
      note: " Fix ",
    });
    expect(stopTimer.outcome).toBe("saved");
    expect(stopTimer.entry).toMatchObject({
      source: "timer",
      note: "Fix",
      date: dayIn(zone, startedAt),
      accountId: member.id,
    });
    expect(stopTimer.entry?.durationSeconds).toBeGreaterThanOrEqual(7200);
    expect((await asMember.call<Running>(Mine)).myTimer).toBeNull();
    const none = await asMember.attempt(Stop);
    expect(codeOf(none)).toBe("time-tracking.errors.no-timer");
  });

  test("two starts at once leave one timer", async () => {
    const { asMember, organisation, issue, make } = await tracked();
    const other = await make();
    const answers = await Promise.all(
      [issue.id, other, issue.id, other].map((issueId) =>
        asMember.attempt(Start, { issueId }),
      ),
    );
    expect(answers.every((answer) => !answer.errors)).toBe(true);
    expect(await timersOn(organisation.id)).toHaveLength(1);
  });

  test("starting elsewhere saves the previous one, and can be undone", async () => {
    const { asMember, member, organisation, issue, make } = await tracked();
    const other = await make();
    const first = await asMember.call<Started>(Start, { issueId: issue.id });
    await startedAgo(organisation.id, member.id, 600);
    const same = await asMember.call<Started>(Start, { issueId: issue.id });
    expect(same.startTimer.stopped).toBeNull();
    expect(same.startTimer.timer.id).toBe(first.startTimer.timer.id);
    const { startTimer } = await asMember.call<Started>(Start, {
      issueId: other,
    });
    expect(startTimer.timer.issueId).toBe(other);
    expect(startTimer.stopped).toMatchObject({
      issueId: issue.id,
      outcome: "saved",
    });
    const undone = await asMember.call<Started>(Start, { issueId: issue.id });
    expect(undone.startTimer.stopped?.outcome).toBe("tooShort");
    await asMember.call(Remove, { id: startTimer.stopped?.entry?.id });
  });

  test("under a minute saves nothing, over a day is capped", async () => {
    const { asMember, member, organisation, issue } = await tracked();
    await asMember.call(Start, { issueId: issue.id });
    await startedAgo(organisation.id, member.id, 30);
    const short = await asMember.call<{ stopTimer: Stopped }>(Stop);
    expect(short.stopTimer).toMatchObject({
      outcome: "tooShort",
      entry: null,
    });
    await asMember.call(Start, { issueId: issue.id });
    await startedAgo(organisation.id, member.id, 100_000);
    const long = await asMember.call<{ stopTimer: Stopped }>(Stop);
    expect(long.stopTimer.outcome).toBe("capped");
    expect(long.stopTimer.entry?.durationSeconds).toBe(86_400);
  });

  test("an archived project keeps the timer, never stuck", async () => {
    const { asOwner, asMember, member, organisation, projectId, issue } =
      await tracked();
    await asMember.call(Start, { issueId: issue.id });
    await startedAgo(organisation.id, member.id, 600);
    await asOwner.call(Archive, { id: projectId });
    const refused = await asMember.attempt(Stop);
    expect(codeOf(refused)).toBe("issues.errors.project-archived");
    expect(await timersOn(organisation.id)).toHaveLength(1);
    const { discardTimer } = await asMember.call<{ discardTimer: boolean }>(
      Discard,
    );
    expect(discardTimer).toBe(true);
  });

  test("a switch drops a time that cannot be saved", async () => {
    const { asOwner, asMember, member, organisation, issue } = await tracked();
    const { createProject } = await asOwner.call<{
      createProject: { id: string };
    }>(`mutation { createProject(input: { key: "OLD", name: "Old" }) { id } }`);
    const { createIssue } = await asOwner.call<{
      createIssue: { id: string };
    }>(
      `mutation($input: CreateIssueInput!) { createIssue(input: $input) { id } }`,
      { input: { projectId: createProject.id, title: "Old work" } },
    );
    await asMember.call(Start, { issueId: createIssue.id });
    await startedAgo(organisation.id, member.id, 600);
    await asOwner.call(Archive, { id: createProject.id });
    const { startTimer } = await asMember.call<Started>(Start, {
      issueId: issue.id,
    });
    expect(startTimer.stopped).toMatchObject({
      issueId: createIssue.id,
      outcome: "unsaved",
      entry: null,
    });
    expect(await timersOn(organisation.id)).toHaveLength(1);
  });

  test("with tracking off it is still read and discarded", async () => {
    const { asOwner, asMember, issue } = await tracked();
    await asMember.call(Start, { issueId: issue.id });
    await asOwner.call(Enable, { on: false });
    for (const [query, variables] of [
      [Start, { issueId: issue.id }],
      [Stop, {}],
    ] as const) {
      const off = await asMember.attempt(query, variables);
      expect(codeOf(off)).toBe("time-tracking.errors.disabled");
    }
    expect((await asMember.call<Running>(Mine)).myTimer).not.toBeNull();
    await asMember.call(Discard);
    expect((await asMember.call<Running>(Mine)).myTimer).toBeNull();
  });

  test("who lost the right to log still discards", async () => {
    const { asOwner, asMember, asViewer, member, issue } = await tracked();
    const refused = await asViewer.attempt(Start, { issueId: issue.id });
    expect(codeOf(refused)).toBe("auth.errors.forbidden");
    await asMember.call(Start, { issueId: issue.id });
    await asOwner.call(
      `mutation($id: ID!) { changeMemberRole(id: $id, role: viewer) { role } }`,
      { id: member.id },
    );
    const stop = await asMember.attempt(Stop);
    expect(codeOf(stop)).toBe("auth.errors.forbidden");
    const { discardTimer } = await asMember.call<{ discardTimer: boolean }>(
      Discard,
    );
    expect(discardTimer).toBe(true);
  });

  test("deleting the issue takes its timer", async () => {
    const { asOwner, asMember, organisation, projectId, issue } =
      await tracked();
    await asMember.call(Start, { issueId: issue.id });
    await asOwner.call(Delete, { id: issue.id, projectId });
    expect(await timersOn(organisation.id)).toHaveLength(0);
  });
});
