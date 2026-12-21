import { describe, expect, test } from "bun:test";
import { Create, CreateLabel, type Issue, withProject } from "~/issues";

const SetTemplate = `mutation($projectId: ID!, $type: IssueType!, $input: IssueTemplateInput!) {
  setIssueTemplate(projectId: $projectId, type: $type, input: $input) { id }
}`;

describe("creating issues from a template", () => {
  test("a Bug with no description gets the template, a given description keeps its own", async () => {
    const { asOwner, project } = await withProject();
    const bare = await asOwner.call<{
      createIssue: Issue & { description: string };
    }>(Create, {
      input: { projectId: project.id, title: "Broken", type: "bug" },
    });
    expect(bare.createIssue.description).toContain("Steps to reproduce");
    const own = await asOwner.call<{
      createIssue: Issue & { description: string };
    }>(Create, {
      input: {
        projectId: project.id,
        title: "Mine",
        type: "bug",
        description: "My own words",
      },
    });
    expect(own.createIssue.description).toBe("My own words");
    // A type with no template is as it always was.
    const task = await asOwner.call<{
      createIssue: Issue & { description: string };
    }>(Create, { input: { projectId: project.id, title: "Plain" } });
    expect(task.createIssue.description).toBe("");
  });

  test("priority and labels come from the template for each field left out", async () => {
    const { asOwner, project } = await withProject();
    const { createLabel: label } = await asOwner.call<{
      createLabel: { id: string };
    }>(CreateLabel, {
      input: { projectId: project.id, name: "chore", colour: "#112233" },
    });
    await asOwner.call(SetTemplate, {
      projectId: project.id,
      type: "task",
      input: { description: "Plan", priority: "high", labelIds: [label.id] },
    });
    const templated = await asOwner.call<{ createIssue: Issue }>(Create, {
      input: { projectId: project.id, title: "T" },
    });
    expect(templated.createIssue).toMatchObject({
      priority: "high",
      labelIds: [label.id],
    });
    const given = await asOwner.call<{ createIssue: Issue }>(Create, {
      input: {
        projectId: project.id,
        title: "G",
        priority: "low",
        labelIds: [],
      },
    });
    expect(given.createIssue).toMatchObject({ priority: "low", labelIds: [] });
  });
});
