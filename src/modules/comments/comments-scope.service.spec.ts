import { describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import { CreateProject, comment, List, type Listing, setup } from "~/comments";
import { codeOf } from "~/http";

const kit = authApp();
const Add = `mutation($issueId: ID!, $input: AddCommentInput!, $projectId: ID) {
  addComment(issueId: $issueId, input: $input, projectId: $projectId) { id }
}`;
const Edit = `mutation($id: ID!, $input: EditCommentInput!, $projectId: ID) {
  editComment(id: $id, input: $input, projectId: $projectId) { id body }
}`;
const Del = `mutation($id: ID!, $projectId: ID) {
  deleteComment(id: $id, projectId: $projectId)
}`;

async function twoProjects() {
  const t = await setup(kit);
  const { createProject: other } = await t.asOwner.call<{
    createProject: { id: string };
  }>(CreateProject, { input: { key: "CMB", name: "Beta" } });
  const { issue } = await t.asOwner.call<{ issue: { projectId: string } }>(
    `query($key: String!) { issue(key: $key) { projectId } }`,
    { key: (t.issue as { id: string; key: string }).key },
  );
  const project = issue.projectId;
  return { t, other: other.id, project };
}

describe("the project of a comment write", () => {
  test("addComment refuses an issue of another project", async () => {
    const { t, other, project } = await twoProjects();
    const refused = await t.asOwner.attempt(Add, {
      issueId: t.issue.id,
      input: { body: "Hi" },
      projectId: other,
    });
    expect(codeOf(refused)).toBe("comments.errors.wrong-project");
    const own = await t.asOwner.attempt(Add, {
      issueId: t.issue.id,
      input: { body: "Hi" },
      projectId: project,
    });
    expect(codeOf(own)).toBeUndefined();
    const bare = await t.asOwner.attempt(Add, {
      issueId: t.issue.id,
      input: { body: "Hi" },
    });
    expect(codeOf(bare)).toBeUndefined();
    const empty = await t.asOwner.attempt(Add, {
      issueId: t.issue.id,
      input: { body: "Hi" },
      projectId: "",
    });
    expect(codeOf(empty)).toBe("validation.errors.invalid-input");
  });

  test("deleteComment refuses a comment of another project and keeps it", async () => {
    const { t, other, project } = await twoProjects();
    const c = await comment(t.asOwner, t.issue.id, "Mine");
    const refused = await t.asOwner.attempt(Del, {
      id: c.id,
      projectId: other,
    });
    expect(codeOf(refused)).toBe("comments.errors.wrong-project");
    const gone = await t.asOwner.attempt(Del, { id: c.id, projectId: project });
    expect(codeOf(gone)).toBeUndefined();
  });

  test("editComment refuses a comment of another project and leaves its body", async () => {
    const { t, other, project } = await twoProjects();
    const c = await comment(t.asOwner, t.issue.id, "Before");
    const refused = await t.asOwner.attempt(Edit, {
      id: c.id,
      input: { body: "After" },
      projectId: other,
    });
    expect(codeOf(refused)).toBe("comments.errors.wrong-project");
    const read = async () =>
      (
        await t.asOwner.call<Listing>(List, { issueId: t.issue.id })
      ).comments.nodes.find((node) => node.id === c.id)?.body;
    expect(await read()).toBe("Before");
    const own = await t.asOwner.call<{ editComment: { body: string } }>(Edit, {
      id: c.id,
      input: { body: "Own" },
      projectId: project,
    });
    expect(own.editComment.body).toBe("Own");
    expect(await read()).toBe("Own");
  });
});
