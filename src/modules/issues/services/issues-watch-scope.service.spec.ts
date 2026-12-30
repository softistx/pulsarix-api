import { describe, expect, test } from "bun:test";
import { memberWith } from "~/auth";
import { codeOf } from "~/http";
import {
  Create,
  CreateProject,
  type Issue,
  kit,
  Unwatch,
  Watch,
  withProject,
} from "~/issues";
import { Archive } from "~/projects";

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

type Watched = { watching: boolean; watcherIds: string[] };

describe("a viewer watching an issue", () => {
  test("watches and unwatches for themselves, and writes nothing else", async () => {
    const t = await withProject("SWE");
    const viewer = await memberWith(
      kit,
      t.organisation.id,
      t.owner.token,
      "viewer",
    );
    const asViewer = kit.client(viewer.token, {
      organisation: t.organisation.id,
    });
    const issue = await t.make("Read only");
    const at = { id: issue.id, projectId: t.project.id };

    const on = await asViewer.call<{ watchIssue: Watched }>(Watch, at);
    expect(on.watchIssue.watching).toBe(true);
    expect(on.watchIssue.watcherIds).toContain(viewer.id);

    await t.asOwner.call(
      `mutation($id: ID!, $projectId: ID!) {
        updateIssue(id: $id, projectId: $projectId, input: { title: "Changed" }) { id }
      }`,
      at,
    );
    await kit.settled();
    const { notifications } = await asViewer.call<{
      notifications: { edges: { node: { kind: string } }[] };
    }>(`{ notifications(first: 10) { edges { node { kind } } } }`);
    expect(notifications.edges.length).toBeGreaterThan(0);

    const refused = await asViewer.attempt(
      `mutation($id: ID!, $projectId: ID!) {
        updateIssue(id: $id, projectId: $projectId, input: { title: "No" }) { id }
      }`,
      at,
    );
    expect(codeOf(refused)).toBe("auth.errors.forbidden");

    const off = await asViewer.call<{ unwatchIssue: Watched }>(Unwatch, at);
    expect(off.unwatchIssue.watching).toBe(false);
    expect(off.unwatchIssue.watcherIds).not.toContain(viewer.id);
    expect(off.unwatchIssue.watcherIds).toContain(t.owner.id);
  });

  test("an archived project refuses the watch and still allows the unwatch", async () => {
    const t = await withProject("SWF");
    const viewer = await memberWith(
      kit,
      t.organisation.id,
      t.owner.token,
      "viewer",
    );
    const asViewer = kit.client(viewer.token, {
      organisation: t.organisation.id,
    });
    const issue = await t.make("Archived");
    const at = { id: issue.id, projectId: t.project.id };
    await t.asOwner.call(Archive, { id: t.project.id });

    const refused = await asViewer.attempt(Watch, at);
    expect(codeOf(refused)).toBe("issues.errors.project-archived");
    const off = await asViewer.call<{ unwatchIssue: Watched }>(Unwatch, at);
    expect(off.unwatchIssue.watching).toBe(false);
  });

  test("an issue of another organisation is not found", async () => {
    const theirs = await withProject("SWG");
    const issue = await theirs.make("Theirs");
    const mine = await withProject("SWH");
    const viewer = await memberWith(
      kit,
      mine.organisation.id,
      mine.owner.token,
      "viewer",
    );
    const refused = await kit
      .client(viewer.token, { organisation: mine.organisation.id })
      .attempt(Watch, { id: issue.id, projectId: mine.project.id });
    expect(codeOf(refused)).toBe("issues.errors.not-found");
  });
});
