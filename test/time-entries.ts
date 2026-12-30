import { dayIn } from "@softistx/alxia";
import { authApp } from "~/auth";
import { setup } from "~/comments";

export const Enable = `mutation($on: Boolean) {
  updateOrganisation(input: { timeTracking: $on }) { timeTracking }
}`;
const entryFields = `id issueId projectId accountId loggedBy date durationSeconds note source version`;
export const Log = `mutation($issueId: ID!, $input: LogTimeInput!) {
  logTime(issueId: $issueId, input: $input) { ${entryFields} }
}`;
export const Correct = `mutation($id: ID!, $input: UpdateTimeEntryInput!) {
  updateTimeEntry(id: $id, input: $input) { ${entryFields} }
}`;
export const Remove = `mutation($id: ID!) { deleteTimeEntry(id: $id) }`;
export const MoveTime = `mutation($from: ID!, $to: ID!) {
  moveIssueTime(fromIssueId: $from, toIssueId: $to) { id }
}`;
export const History = `query($issueId: ID) {
  activity(issueId: $issueId) { nodes { changes { field from to } } }
}`;
const IssueTimes = `query($projectId: ID!) {
  issues(projectId: $projectId) {
    nodes { id time { ownSeconds totalSeconds mySeconds remainingSeconds } }
  }
}`;
const MakeIssue = `mutation($input: CreateIssueInput!) {
  createIssue(input: $input) { id }
}`;

export interface Entry {
  id: string;
  issueId: string;
  projectId: string;
  accountId: string;
  loggedBy: string;
  date: string;
  durationSeconds: number;
  note: string | null;
  source: string;
  version: number;
}
interface Times {
  issues: {
    nodes: {
      id: string;
      time: {
        ownSeconds: number;
        totalSeconds: number;
        mySeconds: number;
        remainingSeconds: number | null;
      } | null;
    }[];
  };
}

export const today = (timeZone = "UTC") => dayIn(timeZone, new Date());

// An organisation with its members, one project and issue, tracking time
// unless `on` is false.
export async function tracked(on = true) {
  const kit = authApp();
  const base = await setup(kit);
  if (on) await base.asOwner.call(Enable, { on: true });
  const { projects } = await base.asOwner.call<{
    projects: { id: string }[];
  }>(`query { projects { id } }`);
  const projectId = projects[0]?.id ?? "";
  const make = async (extra: Record<string, unknown> = {}) =>
    (
      await base.asOwner.call<{ createIssue: { id: string } }>(MakeIssue, {
        input: { projectId, title: "Work", ...extra },
      })
    ).createIssue.id;
  const log = async (
    client: typeof base.asOwner,
    issueId: string,
    input: Record<string, unknown> = {},
  ) =>
    (
      await client.call<{ logTime: Entry }>(Log, {
        issueId,
        input: { date: today(), durationSeconds: 600, ...input },
      })
    ).logTime;
  const times = async (client: typeof base.asOwner, id: string) => {
    const data = await client.call<Times>(IssueTimes, { projectId });
    return data.issues.nodes.find((node) => node.id === id)?.time;
  };
  return { ...base, kit, projectId, make, log, times };
}
