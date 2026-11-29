import { describe, expect, test } from "bun:test";
import { CreateIssue } from "~/activity";
import { authApp } from "~/auth";
import { codeOf } from "~/http";
import type { Project } from "~/projects";
import {
  ByKey,
  Create,
  CreateLabel,
  CreateStatus,
  withProject,
} from "~/projects";

const kit = authApp();

const UpdateStatusIn = `mutation($id: ID!, $input: UpdateStatusInput!, $projectId: ID!) {
  updateStatus(id: $id, input: $input, projectId: $projectId) { id name }
}`;
const DeleteStatusIn = `mutation($id: ID!, $projectId: ID!) {
  deleteStatus(id: $id, projectId: $projectId)
}`;
const UpdateLabelIn = `mutation($id: ID!, $input: UpdateLabelInput!, $projectId: ID!) {
  updateLabel(id: $id, input: $input, projectId: $projectId) { id name }
}`;
const DeleteLabelIn = `mutation($id: ID!, $projectId: ID!) {
  deleteLabel(id: $id, projectId: $projectId)
}`;

const WRONG = "projects.errors.wrong-project";

async function twoProjects() {
  const { asOwner, project } = await withProject(kit);
  const { createProject: other } = await asOwner.call<{
    createProject: Project;
  }>(Create, { input: { key: "BET", name: "Beta" } });
  const { createStatus: status } = await asOwner.call<{
    createStatus: { id: string };
  }>(CreateStatus, {
    input: {
      projectId: project.id,
      name: "Review",
      category: "inProgress",
      colour: "#00ff00",
    },
  });
  const { createLabel: label } = await asOwner.call<{
    createLabel: { id: string };
  }>(CreateLabel, {
    input: { projectId: project.id, name: "bug", colour: "#ff0000" },
  });
  const { createIssue: issue } = await asOwner.call<{
    createIssue: { key: string };
  }>(CreateIssue, {
    input: { projectId: project.id, title: "Tagged", labelIds: [label.id] },
  });
  const labelIdsOfIssue = async () =>
    (
      await asOwner.call<{ issue: { labelIds: string[] } }>(
        `query($key: String!) { issue(key: $key) { labelIds } }`,
        { key: issue.key },
      )
    ).issue.labelIds;
  const read = async () =>
    (await asOwner.call<{ project: Project }>(ByKey, { key: project.key }))
      .project;
  return { asOwner, project, other, status, label, read, labelIdsOfIssue };
}

describe("the project of the status and label writes", () => {
  test("updateStatus refuses another project and changes nothing", async () => {
    const t = await twoProjects();
    const vars = { id: t.status.id, input: { name: "Moved" } };
    const refused = await t.asOwner.attempt(UpdateStatusIn, {
      ...vars,
      projectId: t.other.id,
    });
    expect(codeOf(refused)).toBe(WRONG);
    expect((await t.read()).statuses.map((s) => s.name)).toContain("Review");
    const own = await t.asOwner.call<{ updateStatus: { name: string } }>(
      UpdateStatusIn,
      { ...vars, projectId: t.project.id },
    );
    expect(own.updateStatus.name).toBe("Moved");
  });

  test("deleteStatus refuses another project and deletes nothing", async () => {
    const t = await twoProjects();
    const refused = await t.asOwner.attempt(DeleteStatusIn, {
      id: t.status.id,
      projectId: t.other.id,
    });
    expect(codeOf(refused)).toBe(WRONG);
    expect((await t.read()).statuses.map((s) => s.id)).toContain(t.status.id);
    await t.asOwner.call(DeleteStatusIn, {
      id: t.status.id,
      projectId: t.project.id,
    });
    expect((await t.read()).statuses.map((s) => s.id)).not.toContain(
      t.status.id,
    );
  });

  test("updateLabel refuses another project and changes nothing", async () => {
    const t = await twoProjects();
    const vars = { id: t.label.id, input: { name: "defect" } };
    const refused = await t.asOwner.attempt(UpdateLabelIn, {
      ...vars,
      projectId: t.other.id,
    });
    expect(codeOf(refused)).toBe(WRONG);
    expect((await t.read()).labels.map((l) => l.name)).toEqual(["bug"]);
    const own = await t.asOwner.call<{ updateLabel: { name: string } }>(
      UpdateLabelIn,
      { ...vars, projectId: t.project.id },
    );
    expect(own.updateLabel.name).toBe("defect");
  });

  test("deleteLabel refuses another project and deletes nothing", async () => {
    const t = await twoProjects();
    const refused = await t.asOwner.attempt(DeleteLabelIn, {
      id: t.label.id,
      projectId: t.other.id,
    });
    expect(codeOf(refused)).toBe(WRONG);
    expect((await t.read()).labels).toHaveLength(1);
    expect(await t.labelIdsOfIssue()).toEqual([t.label.id]);
    await t.asOwner.call(DeleteLabelIn, {
      id: t.label.id,
      projectId: t.project.id,
    });
    expect((await t.read()).labels).toHaveLength(0);
  });

  test("a missing record is 404 whatever projectId is named", async () => {
    const t = await twoProjects();
    const missing = "0".repeat(24);
    for (const [doc, vars, code] of [
      [
        UpdateStatusIn,
        { input: { name: "x" } },
        "projects.errors.status-not-found",
      ],
      [
        UpdateLabelIn,
        { input: { name: "x" } },
        "projects.errors.label-not-found",
      ],
      [DeleteStatusIn, {}, "projects.errors.status-not-found"],
      [DeleteLabelIn, {}, "projects.errors.label-not-found"],
    ] as const) {
      const refused = await t.asOwner.attempt(doc, {
        id: missing,
        projectId: t.other.id,
        ...vars,
      });
      expect(codeOf(refused)).toBe(code);
    }
  });
});
