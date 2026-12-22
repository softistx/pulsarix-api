import { Move, withProject } from "~/issues";

const shown = `transitions { from to conditions { kind field roles } effects { kind } }`;
export const SetFlow = `mutation($projectId: ID!, $input: WorkflowInput!) {
  setWorkflow(projectId: $projectId, input: $input) { ${shown} }
}`;
export const Read = `query($key: String!) { project(key: $key) { workflows { ${shown} } } }`;
export const Offered = `query($key: String!) { issue(key: $key) {
  transitions { status { id } blockedBy { kind field roles } }
} }`;
const ReadStatus = `query($key: String!) { issue(key: $key) { statusId assigneeId } }`;

// A project whose workflow the test sets, and the calls on it.
export async function setup() {
  const t = await withProject();
  const projectId = t.project.id;
  const set = (input: object) =>
    t.asOwner.attempt(SetFlow, { projectId, input });
  // Any move to `to`, under `conditions`.
  const guard = async (to: string, ...conditions: object[]) =>
    t.asOwner.call(SetFlow, {
      projectId,
      input: { transitions: [{ to, conditions }] },
    });
  const move = (id: string, statusId: string) =>
    t.asOwner.attempt(Move, { id, statusId, projectId });
  const blocked = async (key: string, to: string) => {
    const { issue } = await t.asOwner.call<{
      issue: {
        transitions: {
          status: { id: string };
          blockedBy: { kind: string }[];
        }[];
      };
    }>(Offered, { key });
    return issue.transitions
      .find((m) => m.status.id === to)
      ?.blockedBy.map((c) => c.kind);
  };
  const read = async (key: string) =>
    (
      await t.asOwner.call<{
        issue: { statusId: string; assigneeId: string | null };
      }>(ReadStatus, { key })
    ).issue;
  return { ...t, projectId, set, guard, move, blocked, read };
}

export const required = (field: string) => ({ requiredField: { field } });
export const failure = "workflow.errors.condition-failed";
