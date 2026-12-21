import { describe, expect, test } from "bun:test";
import { authApp, memberWith } from "~/auth";
import { codeOf } from "~/http";
import {
  ByKey,
  Create,
  CreateLabel,
  DeleteLabel,
  withProject,
} from "~/projects";

const kit = authApp();

const fields = "id projectId type description priority labelIds";
const Templates = `query($key: String!) { project(key: $key) { templates { ${fields} } } }`;
const SetTemplate = `mutation($projectId: ID!, $type: IssueType!, $input: IssueTemplateInput!) {
  setIssueTemplate(projectId: $projectId, type: $type, input: $input) { ${fields} }
}`;
const Clear = `mutation($projectId: ID!, $type: IssueType!) {
  clearIssueTemplate(projectId: $projectId, type: $type)
}`;

interface Template {
  id: string;
  projectId: string;
  type: string;
  description: string;
  priority: string;
  labelIds: string[];
}

describe("issue templates", () => {
  test("a new project has a Bug and a Story template, in the organisation's language", async () => {
    const { asOwner, project } = await withProject(kit);
    const read = await asOwner.call<{ project: { templates: Template[] } }>(
      Templates,
      { key: project.key },
    );
    const byType = Object.fromEntries(
      read.project.templates.map((t) => [t.type, t]),
    );
    expect(Object.keys(byType).sort()).toEqual(["bug", "story"]);
    expect(byType["bug"]?.description).toContain("Steps to reproduce");
    expect(byType["bug"]?.description).toContain("Expected");
    expect(byType["bug"]?.description).toContain("Actual");
    expect(byType["story"]?.description).toContain("I want");
    expect(byType["story"]?.description).toContain("Acceptance criteria");
    expect(byType["bug"]).toMatchObject({
      priority: "none",
      labelIds: [],
      projectId: project.id,
    });
  });

  test("set replaces the template of a type, clear removes it", async () => {
    const { asOwner, project } = await withProject(kit);
    const { createLabel: label } = await asOwner.call<{
      createLabel: { id: string };
    }>(CreateLabel, {
      input: { projectId: project.id, name: "triage", colour: "#ff0000" },
    });
    const set = await asOwner.call<{ setIssueTemplate: Template }>(
      SetTemplate,
      {
        projectId: project.id,
        type: "task",
        input: { description: "Do it", priority: "high", labelIds: [label.id] },
      },
    );
    expect(set.setIssueTemplate).toMatchObject({
      type: "task",
      description: "Do it",
      priority: "high",
      labelIds: [label.id],
    });
    // Whole: a field left out is the empty one, and the same row is kept.
    const again = await asOwner.call<{ setIssueTemplate: Template }>(
      SetTemplate,
      {
        projectId: project.id,
        type: "task",
        input: { description: "Again" },
      },
    );
    expect(again.setIssueTemplate).toMatchObject({
      id: set.setIssueTemplate.id,
      description: "Again",
      priority: "none",
      labelIds: [],
    });
    const cleared = await asOwner.call<{ clearIssueTemplate: boolean }>(Clear, {
      projectId: project.id,
      type: "task",
    });
    expect(cleared.clearIssueTemplate).toBe(true);
    expect(
      (
        await asOwner.call<{ clearIssueTemplate: boolean }>(Clear, {
          projectId: project.id,
          type: "task",
        })
      ).clearIssueTemplate,
    ).toBe(false);
    const read = await asOwner.call<{ project: { templates: Template[] } }>(
      Templates,
      { key: project.key },
    );
    expect(read.project.templates.map((t) => t.type).sort()).toEqual([
      "bug",
      "story",
    ]);
  });

  test("an unknown label or project is refused", async () => {
    const { asOwner, project } = await withProject(kit);
    const { createProject: other } = await asOwner.call<{
      createProject: { id: string };
    }>(Create, { input: { key: "BET", name: "Beta" } });
    const { createLabel: foreign } = await asOwner.call<{
      createLabel: { id: string };
    }>(CreateLabel, {
      input: { projectId: other.id, name: "beta", colour: "#00ff00" },
    });
    expect(
      codeOf(
        await asOwner.attempt(SetTemplate, {
          projectId: project.id,
          type: "bug",
          input: { labelIds: [foreign.id] },
        }),
      ),
    ).toBe("projects.errors.label-not-found");
    const missing = "0".repeat(24);
    expect(
      codeOf(
        await asOwner.attempt(SetTemplate, {
          projectId: missing,
          type: "bug",
          input: {},
        }),
      ),
    ).toBe("projects.errors.not-found");
    expect(
      codeOf(await asOwner.attempt(Clear, { projectId: missing, type: "bug" })),
    ).toBe("projects.errors.not-found");
  });

  test("a deleted label leaves the templates that named it", async () => {
    const { asOwner, project } = await withProject(kit);
    const label = async (name: string) =>
      (
        await asOwner.call<{ createLabel: { id: string } }>(CreateLabel, {
          input: { projectId: project.id, name, colour: "#ff0000" },
        })
      ).createLabel.id;
    const [gone, kept] = [await label("gone"), await label("kept")];
    await asOwner.call(SetTemplate, {
      projectId: project.id,
      type: "bug",
      input: { labelIds: [gone, kept] },
    });
    await asOwner.call(DeleteLabel, { id: gone, projectId: project.id });
    const read = await asOwner.call<{ project: { templates: Template[] } }>(
      Templates,
      { key: project.key },
    );
    expect(
      read.project.templates.find((t) => t.type === "bug")?.labelIds,
    ).toEqual([kept]);
    expect((await asOwner.call(ByKey, { key: project.key })) !== null).toBe(
      true,
    );
  });

  test("setting and clearing need project:manage; reading needs project:read", async () => {
    const { owner, organisation, asOwner, project } = await withProject(kit);
    const member = await memberWith(
      kit,
      organisation.id,
      owner.token,
      "member",
    );
    const asMember = kit.client(member.token, {
      organisation: organisation.id,
    });
    expect(
      codeOf(
        await asMember.attempt(SetTemplate, {
          projectId: project.id,
          type: "bug",
          input: { description: "x" },
        }),
      ),
    ).toBe("auth.errors.forbidden");
    expect(
      codeOf(
        await asMember.attempt(Clear, { projectId: project.id, type: "bug" }),
      ),
    ).toBe("auth.errors.forbidden");
    const read = await asMember.call<{ project: { templates: Template[] } }>(
      Templates,
      { key: project.key },
    );
    expect(read.project.templates).toHaveLength(2);
    expect(
      (
        await asOwner.call<{ clearIssueTemplate: boolean }>(Clear, {
          projectId: project.id,
          type: "bug",
        })
      ).clearIssueTemplate,
    ).toBe(true);
  });
});
