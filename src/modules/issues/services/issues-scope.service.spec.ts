import { describe, expect, test } from "bun:test";
import { codeOf } from "~/http";
import {
  Create,
  CreateProject,
  type Issue,
  kit,
  Update,
  withProject,
} from "~/issues";

const Bulk = `mutation($ids: [ID!]!, $input: BulkUpdateIssueInput!, $projectId: ID!) {
  updateIssues(ids: $ids, input: $input, projectId: $projectId) {
    updated { id priority }
    failures { id code }
  }
}`;
const Del = `mutation($id: ID!, $projectId: ID!) {
  deleteIssue(id: $id, projectId: $projectId)
}`;

interface BulkOut {
  updateIssues: {
    updated: { id: string; priority: string }[];
    failures: { id: string; code: string }[];
  };
}

// Two projects of one organisation: the caller works in `t`, `other` is the
// sibling whose ids it must not reach.
async function twoProjects() {
  const t = await withProject("SCA");
  const { createProject: other } = await t.asOwner.call<{
    createProject: { id: string };
  }>(CreateProject, { input: { key: "SCB", name: "Beta" } });
  const foreign = (
    await t.asOwner.call<{ createIssue: Issue }>(Create, {
      input: { projectId: other.id, title: "Foreign" },
    })
  ).createIssue;
  return { t, other: other.id, foreign };
}

describe("the project of the remaining issue writes", () => {
  test("updateIssues lists a foreign issue in failures and writes only the own ones", async () => {
    const { t, other, foreign } = await twoProjects();
    const mine = await t.make("Mine");
    const result = await t.asOwner.call<BulkOut>(Bulk, {
      ids: [mine.id, foreign.id],
      input: { priority: "high" },
      projectId: t.project.id,
    });
    expect(result.updateIssues.updated.map((i) => i.id)).toEqual([mine.id]);
    expect(result.updateIssues.failures).toEqual([
      { id: foreign.id, code: "issues.errors.wrong-project" },
    ]);
    const wrong = await t.asOwner.call<BulkOut>(Bulk, {
      ids: [mine.id],
      input: { priority: "low" },
      projectId: other,
    });
    expect(wrong.updateIssues.updated).toEqual([]);
    expect(wrong.updateIssues.failures[0]?.code).toBe(
      "issues.errors.wrong-project",
    );
  });

  test("a write whose projectId variable is left out is refused, nothing is written", async () => {
    const { t } = await twoProjects();
    const mine = await t.make("Mine");
    const bare = kit.client(t.owner.token, {
      organisation: t.organisation.id,
      fillProject: false,
    });
    // The document itself leaves the argument out, so the schema must refuse it.
    const left = await bare.attempt(
      "mutation($id: ID!) { deleteIssue(id: $id) }",
      { id: mine.id },
    );
    expect(left.errors).toBeDefined();
    expect(left.errors?.[0]?.extensions?.code).toBe(
      "GRAPHQL_VALIDATION_FAILED",
    );
    expect(left.errors?.[0]?.message).toContain("projectId");
    expect(await t.titles()).toContain("Mine");
  });

  test("updateIssues requires a projectId, a malformed one is invalid input", async () => {
    const { t, foreign } = await twoProjects();
    const mine = await t.make("Mine");
    const bare = await t.asOwner.attempt(Bulk, {
      ids: [mine.id, foreign.id],
      input: { priority: "high" },
      projectId: null,
    });
    expect(codeOf(bare)).toBe("validation.errors.invalid-input");
    const bad = await t.asOwner.attempt(Bulk, {
      ids: [mine.id],
      input: { priority: "low" },
      projectId: "not-an-id",
    });
    expect(codeOf(bad)).toBe("validation.errors.invalid-input");
    const empty = await t.asOwner.attempt(Bulk, {
      ids: [mine.id],
      input: { priority: "low" },
      projectId: "",
    });
    expect(codeOf(empty)).toBe("validation.errors.invalid-input");
  });

  test("deleteIssue refuses an issue of another project and keeps it", async () => {
    const { t, other, foreign } = await twoProjects();
    const mine = await t.make("Mine");
    const refused = await t.asOwner.attempt(Del, {
      id: mine.id,
      projectId: other,
    });
    expect(codeOf(refused)).toBe("issues.errors.wrong-project");
    expect((await t.titles()).includes("Mine")).toBe(true);
    await t.asOwner.call(Del, { id: mine.id, projectId: t.project.id });
    await t.asOwner.call(Del, {
      id: foreign.id,
      projectId: other,
    });
    expect(await t.titles()).not.toContain("Mine");
  });

  test("updateIssue refuses a parent of another project", async () => {
    const { t, foreign } = await twoProjects();
    const mine = await t.make("Mine");
    const refused = await t.asOwner.attempt(Update, {
      id: mine.id,
      input: { parentId: foreign.id },
      projectId: t.project.id,
    });
    expect(codeOf(refused)).toBe("validation.errors.invalid-input");
  });
});
