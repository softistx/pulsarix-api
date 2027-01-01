import { describe, expect, test } from "bun:test";
import { authApp, memberWith } from "~/auth";
import { codeOf } from "~/http";
import { Create, withProject } from "~/projects";

const kit = authApp();

const fields =
  "id projectId name kind options { id label colour } types order archivedAt";
const CreateField = `mutation($input: CreateCustomFieldInput!) {
  createCustomField(input: $input) { ${fields} }
}`;
const UpdateField = `mutation($id: ID!, $input: UpdateCustomFieldInput!, $projectId: ID!) {
  updateCustomField(id: $id, input: $input, projectId: $projectId) { ${fields} }
}`;
const Reorder = `mutation($projectId: ID!, $ids: [ID!]!) {
  reorderCustomFields(projectId: $projectId, ids: $ids) { id order }
}`;
const Archive = `mutation($id: ID!, $projectId: ID!) {
  archiveCustomField(id: $id, projectId: $projectId) { ${fields} }
}`;
const Unarchive = `mutation($id: ID!, $projectId: ID!) {
  unarchiveCustomField(id: $id, projectId: $projectId) { ${fields} }
}`;
const Read = `query($key: String!, $all: Boolean) {
  project(key: $key) { fields(includeArchived: $all) { ${fields} } }
}`;

interface Field {
  id: string;
  name: string;
  options: { id: string; label: string; colour: string }[];
  types: string[];
  order: number;
  archivedAt: string | null;
}

async function setup() {
  const context = await withProject(kit);
  const { asOwner, project } = context;
  const add = async (name: string, more: object = {}) =>
    (
      await asOwner.call<{ createCustomField: Field }>(CreateField, {
        input: { projectId: project.id, name, kind: "text", ...more },
      })
    ).createCustomField;
  const refused = async (name: string, more: object = {}) =>
    codeOf(
      await asOwner.attempt(CreateField, {
        input: { projectId: project.id, name, kind: "text", ...more },
      }),
    );
  const list = async (all = false) =>
    (
      await asOwner.call<{ project: { fields: Field[] } }>(Read, {
        key: project.key,
        all,
      })
    ).project.fields;
  return { ...context, add, refused, list };
}

const red = "#ff0000";
const options = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ label: `o${i}`, colour: red }));

describe("custom fields", () => {
  test("creates fields in order, with their options and types", async () => {
    const { add, list, project } = await setup();
    const severity = await add("Severity", {
      kind: "singleChoice",
      options: options(2),
      types: ["bug", "bug"],
    });
    await add("Notes");
    expect(severity).toMatchObject({
      projectId: project.id,
      types: ["bug"],
      order: 0,
      archivedAt: null,
    });
    expect(severity.options.map((o) => o.label)).toEqual(["o0", "o1"]);
    expect((await list()).map((f) => [f.name, f.order])).toEqual([
      ["Severity", 0],
      ["Notes", 1],
    ]);
  });

  test("the name is unique per project, folding case and accents", async () => {
    const { add, refused, asOwner, project } = await setup();
    await add("Équipe");
    expect(await refused(" equipe ")).toBe("fields.errors.name-taken");
    const other = await add("Zone");
    expect(
      codeOf(
        await asOwner.attempt(UpdateField, {
          id: other.id,
          projectId: project.id,
          input: { name: "ÉQUIPE" },
        }),
      ),
    ).toBe("fields.errors.name-taken");
    const { createProject: beta } = await asOwner.call<{
      createProject: { id: string };
    }>(Create, { input: { key: "BET", name: "Beta" } });
    await asOwner.call(CreateField, {
      input: { projectId: beta.id, name: "Équipe", kind: "text" },
    });
  });

  test("50 fields per project and 50 options per field", async () => {
    const { add, refused } = await setup();
    expect(
      await refused("Big", { kind: "multiChoice", options: options(51) }),
    ).toBe("fields.errors.too-many");
    await add("f0", { kind: "multiChoice", options: options(50) });
    for (let i = 1; i < 50; i++) await add(`f${i}`);
    expect(await refused("one more")).toBe("fields.errors.too-many");
  }, 30_000);

  test("an update keeps the option ids, and the kind cannot change", async () => {
    const { add, asOwner, project } = await setup();
    const field = await add("Env", {
      kind: "singleChoice",
      options: options(2),
    });
    const [first] = field.options;
    const update = (input: object) =>
      asOwner.attempt(UpdateField, {
        id: field.id,
        projectId: project.id,
        input,
      });
    const { updateCustomField } = await asOwner.call<{
      updateCustomField: Field;
    }>(UpdateField, {
      id: field.id,
      projectId: project.id,
      input: {
        options: [
          { label: "new", colour: red },
          { id: first?.id, label: "renamed", colour: "#00ff00" },
        ],
      },
    });
    expect(updateCustomField.options.map((o) => o.label)).toEqual([
      "new",
      "renamed",
    ]);
    expect(updateCustomField.options[1]?.id).toBe(first?.id ?? "");
    const unknown = { id: "0".repeat(24), label: "x", colour: red };
    expect(codeOf(await update({ options: [unknown] }))).toBe(
      "fields.errors.option-not-found",
    );
    expect(codeOf(await update({ options: [] }))).toBe(
      "validation.errors.invalid-input",
    );
    expect((await update({ kind: "text" })).errors?.length).toBeGreaterThan(0);
  });

  test("an archived field leaves the list, keeps its name and returns last", async () => {
    const { add, refused, list, asOwner, project } = await setup();
    const [a, b, c] = [await add("a"), await add("b"), await add("c")];
    const at = { projectId: project.id };
    await asOwner.call(Archive, { id: a.id, ...at });
    expect((await list()).map((f) => [f.name, f.order])).toEqual([
      ["b", 0],
      ["c", 1],
    ]);
    const all = await list(true);
    expect(all.map((f) => f.name)).toEqual(["b", "c", "a"]);
    expect(all[2]?.archivedAt).not.toBeNull();
    expect(await refused("A")).toBe("fields.errors.name-taken");
    expect(
      codeOf(
        await asOwner.attempt(UpdateField, {
          id: a.id,
          ...at,
          input: { name: "z" },
        }),
      ),
    ).toBe("fields.errors.archived");
    expect(
      codeOf(
        await asOwner.attempt(Reorder, { ...at, ids: [a.id, b.id, c.id] }),
      ),
    ).toBe("fields.errors.archived");
    await asOwner.call(Unarchive, { id: a.id, ...at });
    expect((await list()).map((f) => [f.name, f.order])).toEqual([
      ["b", 0],
      ["c", 1],
      ["a", 2],
    ]);
  });

  test("reorder takes all the active fields, each once", async () => {
    const { add, list, asOwner, project } = await setup();
    const [a, b] = [await add("a"), await add("b")];
    const reorder = (ids: string[]) =>
      asOwner.attempt(Reorder, { projectId: project.id, ids });
    for (const ids of [[a.id], [a.id, a.id], [a.id, "0".repeat(24)]]) {
      expect(codeOf(await reorder(ids))).toBe(
        "validation.errors.invalid-input",
      );
    }
    await asOwner.call(Reorder, { projectId: project.id, ids: [b.id, a.id] });
    expect((await list()).map((f) => f.name)).toEqual(["b", "a"]);
  });

  test("unknown field, other project, and a member without project:manage", async () => {
    const { add, list, asOwner, project, owner, organisation } = await setup();
    const field = await add("a");
    const { createProject: beta } = await asOwner.call<{
      createProject: { id: string };
    }>(Create, { input: { key: "BET", name: "Beta" } });
    const archive = (id: string, projectId: string) =>
      asOwner.attempt(Archive, { id, projectId });
    expect(codeOf(await archive("0".repeat(24), project.id))).toBe(
      "fields.errors.not-found",
    );
    expect(codeOf(await archive(field.id, beta.id))).toBe(
      "projects.errors.wrong-project",
    );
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
        await asMember.attempt(CreateField, {
          input: { projectId: project.id, name: "b", kind: "text" },
        }),
      ),
    ).toBe("auth.errors.forbidden");
    const read = await asMember.call<{ project: { fields: Field[] } }>(Read, {
      key: project.key,
      all: false,
    });
    expect(read.project.fields).toHaveLength((await list()).length);
  });
});
