import { describe, expect, test } from "bun:test";
import { authApp, memberWith } from "~/auth";
import { codeOf } from "~/http";
import { Create as CreateIssue, ByKey as IssueByKey } from "~/issues";
import { Create, withProject } from "~/projects";

const kit = authApp();

const fields = "id key previousKeys icon name";
const Rename = `mutation($id: ID!, $input: UpdateProjectInput!) {
  updateProject(id: $id, input: $input) { ${fields} }
}`;
const Project = `query($key: String!) { project(key: $key) { ${fields} } }`;

interface P {
  id: string;
  key: string;
  previousKeys: string[];
  icon: string | null;
}

describe("a project's icon", () => {
  test("is set, kept when left out, and cleared with null", async () => {
    const { asOwner, project } = await withProject(kit, "ICO");
    const set = await asOwner.call<{ updateProject: P }>(Rename, {
      id: project.id,
      input: { icon: "classic/duotone/house" },
    });
    expect(set.updateProject.icon).toBe("classic/duotone/house");
    const kept = await asOwner.call<{ updateProject: P }>(Rename, {
      id: project.id,
      input: { name: "Beta" },
    });
    expect(kept.updateProject.icon).toBe("classic/duotone/house");
    const cleared = await asOwner.call<{ updateProject: P }>(Rename, {
      id: project.id,
      input: { icon: null },
    });
    expect(cleared.updateProject.icon).toBeNull();
  });

  test("a project is made with one, or without", async () => {
    const { asOwner, project } = await withProject(kit, "ICA");
    expect(
      (await asOwner.call<{ project: P }>(Project, { key: "ICA" })).project
        .icon,
    ).toBeNull();
    expect(project.key).toBe("ICA");
    const made = await asOwner.call<{ createProject: P }>(
      `mutation($input: CreateProjectInput!) { createProject(input: $input) { ${fields} } }`,
      { input: { key: "ICB", name: "B", icon: "sharp/solid/star" } },
    );
    expect(made.createProject.icon).toBe("sharp/solid/star");
  });

  test("anything but family/style/name is refused as an input", async () => {
    const { asOwner, project } = await withProject(kit, "ICR");
    for (const icon of [
      "house",
      "a/b",
      "A/b/c",
      "a/b/c/d",
      "a/b/c d",
      `a/b/${"c".repeat(100)}`,
    ]) {
      const answer = await asOwner.attempt(Rename, {
        id: project.id,
        input: { icon },
      });
      expect(codeOf(answer)).toBe("validation.errors.invalid-input");
    }
  });
});

describe("changing a project's key", () => {
  test("rewrites the issues' keys and keeps the old key", async () => {
    const { asOwner, project } = await withProject(kit, "OLD");
    const first = await asOwner.call<{ createIssue: { id: string } }>(
      CreateIssue,
      { input: { projectId: project.id, title: "One" } },
    );
    await asOwner.call(CreateIssue, {
      input: { projectId: project.id, title: "Two" },
    });
    const renamed = await asOwner.call<{ updateProject: P }>(Rename, {
      id: project.id,
      input: { key: "new1" },
    });
    expect(renamed.updateProject.key).toBe("NEW1");
    expect(renamed.updateProject.previousKeys).toEqual(["OLD"]);
    const one = await asOwner.call<{ issue: { id: string; key: string } }>(
      IssueByKey,
      { key: "NEW1-1" },
    );
    expect(one.issue.id).toBe(first.createIssue.id);
    expect(
      (
        await asOwner.call<{ issue: { key: string } }>(IssueByKey, {
          key: "NEW1-2",
        })
      ).issue.key,
    ).toBe("NEW1-2");
    // A new issue takes the new key.
    const third = await asOwner.call<{ createIssue: { key: string } }>(
      CreateIssue,
      { input: { projectId: project.id, title: "Three" } },
    );
    expect(third.createIssue.key).toBe("NEW1-3");
  });

  test("the old project key and the old issue keys still resolve", async () => {
    const { asOwner, project } = await withProject(kit, "OLDK");
    const made = await asOwner.call<{ createIssue: { id: string } }>(
      CreateIssue,
      { input: { projectId: project.id, title: "One" } },
    );
    await asOwner.call(Rename, { id: project.id, input: { key: "NEWK" } });
    const byOld = await asOwner.call<{ project: P }>(Project, { key: "oldk" });
    expect(byOld.project.id).toBe(project.id);
    expect(byOld.project.key).toBe("NEWK");
    const issue = await asOwner.call<{ issue: { id: string; key: string } }>(
      IssueByKey,
      { key: "oldk-1" },
    );
    expect(issue.issue.id).toBe(made.createIssue.id);
    expect(issue.issue.key).toBe("NEWK-1");
    expect(codeOf(await asOwner.attempt(IssueByKey, { key: "OLDK-9" }))).toBe(
      "issues.errors.not-found",
    );
    expect(codeOf(await asOwner.attempt(IssueByKey, { key: "NOPE-1" }))).toBe(
      "issues.errors.not-found",
    );
  });

  test("another project's current or previous key is refused", async () => {
    const { asOwner, project } = await withProject(kit, "AAA");
    const other = await asOwner.call<{ createProject: P }>(Create, {
      input: { key: "BBB", name: "Other" },
    });
    const current = await asOwner.attempt(Rename, {
      id: project.id,
      input: { key: "bbb" },
    });
    expect(codeOf(current)).toBe("projects.errors.key-taken");
    await asOwner.call(Rename, {
      id: other.createProject.id,
      input: { key: "CCC" },
    });
    const previous = await asOwner.attempt(Rename, {
      id: project.id,
      input: { key: "BBB" },
    });
    expect(codeOf(previous)).toBe("projects.errors.key-reserved");
    // A new project cannot take it either.
    const created = await asOwner.attempt(Create, {
      input: { key: "BBB", name: "Third" },
    });
    expect(codeOf(created)).toBe("projects.errors.key-reserved");
  });

  test("going back to a previous key takes it off the list", async () => {
    const { asOwner, project } = await withProject(kit, "ONE");
    await asOwner.call(Rename, { id: project.id, input: { key: "TWO" } });
    const three = await asOwner.call<{ updateProject: P }>(Rename, {
      id: project.id,
      input: { key: "THREE" },
    });
    expect(three.updateProject.previousKeys).toEqual(["ONE", "TWO"]);
    await asOwner.call(CreateIssue, {
      input: { projectId: project.id, title: "One" },
    });
    const back = await asOwner.call<{ updateProject: P }>(Rename, {
      id: project.id,
      input: { key: "one" },
    });
    expect(back.updateProject.key).toBe("ONE");
    expect(back.updateProject.previousKeys).toEqual(["TWO", "THREE"]);
    expect(
      (
        await asOwner.call<{ issue: { key: string } }>(IssueByKey, {
          key: "THREE-1",
        })
      ).issue.key,
    ).toBe("ONE-1");
  });

  test("a malformed or null key is refused; the same key changes nothing", async () => {
    const { asOwner, project } = await withProject(kit, "SAM");
    for (const key of ["A", "1AB", "AB-C", "ABCDEFGHIJK", null]) {
      const answer = await asOwner.attempt(Rename, {
        id: project.id,
        input: { key },
      });
      expect(codeOf(answer)).toBe("validation.errors.invalid-input");
    }
    const same = await asOwner.call<{ updateProject: P }>(Rename, {
      id: project.id,
      input: { key: "sam" },
    });
    expect(same.updateProject.previousKeys).toEqual([]);
  });

  test("needs the permission that updates the name", async () => {
    const { owner, organisation, project } = await withProject(kit, "PER");
    const member = await memberWith(
      kit,
      organisation.id,
      owner.token,
      "member",
    );
    const answer = await kit
      .client(member.token, { organisation: organisation.id })
      .attempt(Rename, { id: project.id, input: { key: "NOPE" } });
    expect(codeOf(answer)).toBe("auth.errors.forbidden");
  });
});
