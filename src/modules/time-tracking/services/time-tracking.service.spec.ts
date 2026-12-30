import { describe, expect, test } from "bun:test";
import { codeOf } from "~/http";
import { List as Notices } from "~/notifications";
import {
  Correct,
  type Entry,
  History,
  Log,
  Remove,
  today,
  tracked,
} from "~/time-entries";

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

describe("time entries", () => {
  test("a member logs, corrects and deletes their own time", async () => {
    const { asMember, member, issue, log } = await tracked();
    const entry = await log(asMember, issue.id, { note: " Fix " });
    expect(entry).toMatchObject({
      accountId: member.id,
      loggedBy: member.id,
      date: today(),
      durationSeconds: 600,
      note: "Fix",
      source: "manual",
    });
    const { updateTimeEntry } = await asMember.call<{
      updateTimeEntry: Entry;
    }>(Correct, {
      id: entry.id,
      input: { durationSeconds: 900, note: null, version: entry.version },
    });
    expect(updateTimeEntry).toMatchObject({
      durationSeconds: 900,
      note: null,
    });
    const stale = await asMember.attempt(Correct, {
      id: entry.id,
      input: { durationSeconds: 120, version: entry.version },
    });
    expect(codeOf(stale)).toBe("time-tracking.errors.stale-version");
    await asMember.call(Remove, { id: entry.id });
    const gone = await asMember.attempt(Remove, { id: entry.id });
    expect(codeOf(gone)).toBe("time-tracking.errors.entry-not-found");
  });

  test("the day is not in the future and the length stays in bounds", async () => {
    const { asMember, issue } = await tracked();
    const refused = await asMember.attempt(Log, {
      issueId: issue.id,
      input: { date: day(2), durationSeconds: 600 },
    });
    expect(codeOf(refused)).toBe("time-tracking.errors.future-date");
    for (const durationSeconds of [59, 86_401]) {
      const bad = await asMember.attempt(Log, {
        issueId: issue.id,
        input: { date: today(), durationSeconds },
      });
      expect(bad.errors).toBeDefined();
    }
  });

  test("today is read in the organisation's time zone", async () => {
    const { asOwner, issue, log } = await tracked();
    const zone = "Pacific/Kiritimati";
    await asOwner.call(
      `mutation { updateOrganisation(input: { timeZone: "${zone}" }) { id } }`,
    );
    const entry = await log(asOwner, issue.id, { date: today(zone) });
    expect(entry.date).toBe(today(zone));
  });

  test("only time:manage writes or corrects another member's time", async () => {
    const { asMember, asAdmin, asOwner, member, admin, issue, log } =
      await tracked();
    const theirs = await log(asAdmin, issue.id);
    const forOther = await asMember.attempt(Log, {
      issueId: issue.id,
      input: { date: today(), durationSeconds: 600, accountId: admin.id },
    });
    expect(codeOf(forOther)).toBe("auth.errors.forbidden");
    const correct = await asMember.attempt(Correct, {
      id: theirs.id,
      input: { durationSeconds: 60 },
    });
    expect(codeOf(correct)).toBe("time-tracking.errors.entry-not-found");
    const stranger = await asOwner.attempt(Log, {
      issueId: issue.id,
      input: {
        date: today(),
        durationSeconds: 600,
        accountId: crypto.randomUUID(),
      },
    });
    expect(codeOf(stranger)).toBe("time-tracking.errors.unknown-member");
    const logged = await log(asAdmin, issue.id, { accountId: member.id });
    expect(logged).toMatchObject({ accountId: member.id, loggedBy: admin.id });
    await asMember.call(Correct, {
      id: logged.id,
      input: { durationSeconds: 120 },
    });
  });

  test("the member time was logged for is told", async () => {
    const { kit, asAdmin, asMember, member, issue, log } = await tracked();
    await log(asAdmin, issue.id, { accountId: member.id });
    await kit.settled();
    const { notices } = await asMember.call<{
      notices: { edges: { node: { kind: string } }[] };
    }>(Notices);
    expect(notices.edges.map((edge) => edge.node.kind)).toContain("timeLogged");
  });

  test("a viewer logs nothing", async () => {
    const { asViewer, issue } = await tracked();
    const refused = await asViewer.attempt(Log, {
      issueId: issue.id,
      input: { date: today(), durationSeconds: 600 },
    });
    expect(codeOf(refused)).toBe("auth.errors.forbidden");
  });

  test("an archived project takes no time", async () => {
    const { asOwner, projectId, issue } = await tracked();
    await asOwner.call(
      `mutation($id: ID!) { archiveProject(id: $id) { id } }`,
      { id: projectId },
    );
    const refused = await asOwner.attempt(Log, {
      issueId: issue.id,
      input: { date: today(), durationSeconds: 600 },
    });
    expect(codeOf(refused)).toBe("issues.errors.project-archived");
  });

  test("the history hides another member's figures", async () => {
    const { asMember, asAdmin, asOwner, issue, admin, log } = await tracked();
    await log(asAdmin, issue.id);
    interface Read {
      activity: {
        nodes: { changes: { field: string; to: string | null }[] }[];
      };
    }
    const changesFor = async (client: typeof asMember) => {
      const data = await client.call<Read>(History, { issueId: issue.id });
      return data.activity.nodes
        .flatMap((node) => node.changes)
        .filter((change) => change.field.startsWith("time"))
        .map((change) => change.to);
    };
    expect(await changesFor(asOwner)).toEqual([`${today()} 600s`, admin.id]);
    expect(await changesFor(asMember)).toEqual([null, null]);
  });
});
