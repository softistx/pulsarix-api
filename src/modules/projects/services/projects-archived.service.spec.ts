import { describe, expect, test } from "bun:test";
import { CreateField } from "~/fields";
import { codeOf } from "~/http";
import { intakeKit } from "~/intake";
import { Unwatch, Watch, withProject } from "~/issues";
import {
  Archive,
  CreateLabel,
  CreateStatus,
  DeleteLabel,
  DeleteStatus,
  Update,
  UpdateStatus,
} from "~/projects";
import { Accept, inbox, send } from "~/reports";
import { CREATE_KEY_MUTATION } from "~/widget-forms";

const Reorder = `mutation($projectId: ID!, $ids: [ID!]!) { reorderStatuses(projectId: $projectId, ids: $ids) { id } }`;
const UpdateLabel = `mutation($id: ID!, $input: UpdateLabelInput!, $projectId: ID!) { updateLabel(id: $id, input: $input, projectId: $projectId) { id } }`;
const SetTemplate = `mutation($projectId: ID!) { setIssueTemplate(projectId: $projectId, type: task, input: { description: "x" }) { type } }`;
const ClearTemplate = `mutation($projectId: ID!) { clearIssueTemplate(projectId: $projectId, type: task) }`;
const SetWorkflow = `mutation($projectId: ID!) { setWorkflow(projectId: $projectId, input: {}) { version } }`;
const ResetWorkflow = `mutation($projectId: ID!) { resetWorkflow(projectId: $projectId) }`;

const UpdateKey = `mutation($id: ID!, $projectId: ID!) { updateWidgetKey(id: $id, projectId: $projectId, input: { active: false }) { id } }`;
const RotateKey = `mutation($id: ID!, $projectId: ID!) { rotateWidgetKey(id: $id, projectId: $projectId) { id } }`;
const NewSecret = `mutation($id: ID!, $projectId: ID!) { generateWidgetIdentitySecret(keyId: $id, projectId: $projectId) { secret } }`;
const RevokeKey = `mutation($id: ID!, $projectId: ID!) { revokeWidgetKey(id: $id, projectId: $projectId) }`;

const archived = "issues.errors.project-archived";

describe("an archived project", () => {
  test("refuses every change to its settings", async () => {
    const t = await withProject();
    const projectId = t.project.id;
    const { createLabel } = await t.asOwner.call<{
      createLabel: { id: string };
    }>(CreateLabel, {
      input: { projectId, name: "bug", colour: "#000000" },
    });
    await t.asOwner.call(Archive, { id: projectId });

    const writes: [string, Record<string, unknown>][] = [
      [Update, { id: projectId, input: { name: "Other" } }],
      [
        CreateStatus,
        {
          input: {
            projectId,
            name: "New",
            category: "todo",
            colour: "#000000",
          },
        },
      ],
      [UpdateStatus, { id: t.todo, projectId, input: { name: "Other" } }],
      [Reorder, { projectId, ids: t.project.statuses.map((s) => s.id) }],
      [DeleteStatus, { id: t.todo, projectId }],
      [CreateLabel, { input: { projectId, name: "new", colour: "#000000" } }],
      [
        UpdateLabel,
        { id: createLabel.id, projectId, input: { name: "Other" } },
      ],
      [DeleteLabel, { id: createLabel.id, projectId }],
      [SetTemplate, { projectId }],
      [ClearTemplate, { projectId }],
      [CreateField, { input: { projectId, name: "Note", kind: "text" } }],
      [SetWorkflow, { projectId }],
      [ResetWorkflow, { projectId }],
    ];
    for (const [document, variables] of writes) {
      expect(codeOf(await t.asOwner.attempt(document, variables))).toBe(
        archived,
      );
    }
  });

  test("may be unwatched but not watched", async () => {
    const t = await withProject();
    const issue = await t.make("watched");
    const variables = { id: issue.id, projectId: t.project.id };
    await t.asOwner.call(Archive, { id: t.project.id });

    expect(codeOf(await t.asOwner.attempt(Watch, variables))).toBe(archived);
    await t.asOwner.call(Unwatch, variables);
  });

  test("takes no accepted request, which stays new", async () => {
    const t = await intakeKit();
    const id = await send(t, { title: "Late" });
    const projectId = t.project.id;
    await t.asOwner.call(Archive, { id: projectId });

    expect(codeOf(await t.asOwner.attempt(Accept, { id, projectId }))).toBe(
      archived,
    );
    expect((await inbox(t, { state: "new" })).nodes).toHaveLength(1);
  });

  test("lets a widget key be revoked, and nothing more", async () => {
    const t = await intakeKit();
    const projectId = t.project.id;
    const id = t.key.id;
    await t.asOwner.call(Archive, { id: projectId });

    const writes: [string, Record<string, unknown>][] = [
      [
        CREATE_KEY_MUTATION,
        { input: { projectId, label: "Late", allowedOrigins: [t.site] } },
      ],
      [UpdateKey, { id, projectId }],
      [RotateKey, { id, projectId }],
      [NewSecret, { id, projectId }],
    ];
    for (const [document, variables] of writes) {
      expect(codeOf(await t.asOwner.attempt(document, variables))).toBe(
        archived,
      );
    }
    await t.asOwner.call(RevokeKey, { id, projectId });
  });
});
