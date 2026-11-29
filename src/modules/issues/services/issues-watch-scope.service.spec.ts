import { describe, expect, test } from "bun:test";
import { codeOf } from "~/http";
import { Create, CreateProject, type Issue, withProject } from "~/issues";

const Watch = `mutation($id: ID!, $projectId: ID!) {
  watchIssue(id: $id, projectId: $projectId) { watching }
}`;
const Unwatch = `mutation($id: ID!, $projectId: ID!) {
  unwatchIssue(id: $id, projectId: $projectId) { watching }
}`;

describe("the project of watchIssue and unwatchIssue", () => {
  test("a foreign project is refused and the watch stays as it was", async () => {
    const t = await withProject("SWA");
    const { createProject: other } = await t.asOwner.call<{
      createProject: { id: string };
    }>(CreateProject, { input: { key: "SWB", name: "Beta" } });
    const mine = await t.make("Mine");
    const refused = await t.asOwner.attempt(Watch, {
      id: mine.id,
      projectId: other.id,
    });
    expect(codeOf(refused)).toBe("issues.errors.wrong-project");
    const own = await t.asOwner.call<{ watchIssue: { watching: boolean } }>(
      Watch,
      { id: mine.id, projectId: t.project.id },
    );
    expect(own.watchIssue.watching).toBe(true);
    const unrefused = await t.asOwner.attempt(Unwatch, {
      id: mine.id,
      projectId: other.id,
    });
    expect(codeOf(unrefused)).toBe("issues.errors.wrong-project");
    const still = await t.asOwner.call<{ watchIssue: { watching: boolean } }>(
      Watch,
      { id: mine.id, projectId: t.project.id },
    );
    expect(still.watchIssue.watching).toBe(true);
    const off = await t.asOwner.call<{
      unwatchIssue: { watching: boolean };
    }>(Unwatch, { id: mine.id, projectId: t.project.id });
    expect(off.unwatchIssue.watching).toBe(false);
  });

  test("an issue made in the other project is refused with the own project", async () => {
    const t = await withProject("SWC");
    const { createProject: other } = await t.asOwner.call<{
      createProject: { id: string };
    }>(CreateProject, { input: { key: "SWD", name: "Beta" } });
    const foreign = (
      await t.asOwner.call<{ createIssue: Issue }>(Create, {
        input: { projectId: other.id, title: "Foreign" },
      })
    ).createIssue;
    const refused = await t.asOwner.attempt(Watch, {
      id: foreign.id,
      projectId: t.project.id,
    });
    expect(codeOf(refused)).toBe("issues.errors.wrong-project");
  });
});
