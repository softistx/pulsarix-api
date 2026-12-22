import { describe, expect, test } from "bun:test";
import { Update, withProject } from "~/issues";

const Parents = `query($projectId: ID!) {
  issues(projectId: $projectId, first: 100) {
    nodes { title parent { key title type } }
  }
}`;

interface Listed {
  issues: {
    nodes: {
      title: string;
      parent: { key: string; title: string; type: string } | null;
    }[];
  };
}

describe("an issue's parent", () => {
  test("is named on every issue of a list, null without one", async () => {
    const t = await withProject();
    const epic = await t.make("Epic", { type: "epic" });
    await t.make("Story", { type: "story", parentId: epic.id });
    const lone = await t.make("Lone");
    const list = async () =>
      (
        await t.asOwner.call<Listed>(Parents, { projectId: t.project.id })
      ).issues.nodes.map((node) => [node.title, node.parent]);
    const parent = { key: epic.key, title: "Epic", type: "epic" };

    expect(await list()).toEqual([
      ["Epic", null],
      ["Story", parent],
      ["Lone", null],
    ]);
    await t.asOwner.call(Update, {
      id: lone.id,
      input: { parentId: epic.id },
      projectId: t.project.id,
    });
    expect((await list())[2]).toEqual(["Lone", parent]);
  });
});
