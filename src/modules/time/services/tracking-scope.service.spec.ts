import { beforeAll, describe, expect, test } from "bun:test";
import { codeOf } from "~/http";
import {
  CreateProject,
  calls,
  factory,
  Log,
  mapProject,
  resetCalls,
  Start,
  Stop,
  setup,
} from "~/time-tracking";
import { useChronix } from "../chronix.client";

beforeAll(() => useChronix(factory));

const StartIn = `mutation($issueId: ID!, $projectId: ID!) {
  startIssueTimer(issueId: $issueId, projectId: $projectId) { startedAt }
}`;
const StopIn = `mutation($issueId: ID!, $projectId: ID!) {
  stopIssueTimer(issueId: $issueId, projectId: $projectId) { id }
}`;
const LogIn = `mutation($issueId: ID!, $input: LogIssueTimeInput!, $projectId: ID!) {
  logIssueTime(issueId: $issueId, input: $input, projectId: $projectId) { id durationSeconds }
}`;

async function twoProjects() {
  const t = await setup();
  mapProject(t.project.id);
  const { createProject: other } = await t.asOwner.call<{
    createProject: { id: string };
  }>(CreateProject, { input: { key: "TIX", name: "Other" } });
  const issue = await t.make("Mine");
  resetCalls();
  return { t, issue, other: other.id };
}

describe("the project of the time writes", () => {
  test("startIssueTimer refuses another project without calling chronix", async () => {
    const { t, issue, other } = await twoProjects();
    const refused = await t.asMember.attempt(StartIn, {
      issueId: issue.id,
      projectId: other,
    });
    expect(codeOf(refused)).toBe("time.errors.wrong-project");
    expect(calls()).toHaveLength(0);
    const own = await t.asMember.attempt(StartIn, {
      issueId: issue.id,
      projectId: t.project.id,
    });
    expect(codeOf(own)).toBeUndefined();
    expect(calls().some((c) => c.op === "startTimer")).toBe(true);
  });

  test("stopIssueTimer refuses another project and leaves the timer running", async () => {
    const { t, issue, other } = await twoProjects();
    await t.asMember.call(Start, {
      projectId: t.project.id,
      issueId: issue.id,
    });
    resetCalls();
    const refused = await t.asMember.attempt(StopIn, {
      issueId: issue.id,
      projectId: other,
    });
    expect(codeOf(refused)).toBe("time.errors.wrong-project");
    expect(calls().some((c) => c.op === "stopTimer")).toBe(false);
    const own = await t.asMember.call<{ stopIssueTimer: { id: string } }>(
      StopIn,
      { issueId: issue.id, projectId: t.project.id },
    );
    expect(own.stopIssueTimer.id).toBeTruthy();
    // A bare call still works (no projectId named).
    const bare = await t.asMember.attempt(Stop, {
      projectId: t.project.id,
      issueId: issue.id,
    });
    expect(codeOf(bare)).toBeUndefined();
  });

  test("logIssueTime refuses another project and logs nothing", async () => {
    const { t, issue, other } = await twoProjects();
    const input = { date: "2026-11-02", durationSeconds: 600 };
    const refused = await t.asMember.attempt(LogIn, {
      issueId: issue.id,
      input,
      projectId: other,
    });
    expect(codeOf(refused)).toBe("time.errors.wrong-project");
    expect(calls().some((c) => c.op === "logTime")).toBe(false);
    const own = await t.asMember.call<{
      logIssueTime: { durationSeconds: number };
    }>(LogIn, { issueId: issue.id, input, projectId: t.project.id });
    expect(own.logIssueTime.durationSeconds).toBe(600);
    const bare = await t.asMember.attempt(Log, {
      projectId: t.project.id,
      issueId: issue.id,
      input,
    });
    expect(codeOf(bare)).toBeUndefined();
  });
});
