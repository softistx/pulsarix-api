import { describe, expect, test } from "bun:test";
import { memberWith } from "~/auth";
import { ArchiveField, kit, UpdateField } from "~/fields";
import {
  ArchiveGlobal,
  globalFixture,
  MakeGlobal,
  SetTypes,
  UnarchiveGlobal,
  UseGlobal,
} from "~/global-fields";
import { codeOf } from "~/http";

const brief = (fields: { name: string; global: boolean; order: number }[]) =>
  fields.map((f) => [f.name, f.global, f.order]);

describe("using a global field in a project", () => {
  test("adds it after the project's fields, with its own types", async () => {
    const t = await globalFixture();
    await t.add("Own");
    const shared = await t.create("Shared");
    const { data } = await t.use(shared.id, t.projectId, ["bug", "bug"]);
    expect(data?.useGlobalCustomField).toMatchObject({
      id: shared.id,
      projectId: t.projectId,
      global: true,
      types: ["bug"],
      order: 1,
    });
    expect(brief(await t.fields())).toEqual([
      ["Own", false, 0],
      ["Shared", true, 1],
    ]);
    const again = await t.use(shared.id);
    expect(again.data?.useGlobalCustomField.types).toEqual(["bug"]);
    expect((await t.listed())[0]?.projects).toEqual([{ id: t.projectId }]);
  });

  test("keeps the types and the order to each project", async () => {
    const t = await globalFixture();
    const other = await t.another("OTH");
    const shared = await t.used("Shared");
    const own = await t.add("Own");
    await t.use(shared.id, other.id);
    await t.asOwner.call(SetTypes, {
      fieldId: shared.id,
      projectId: t.projectId,
      types: ["epic"],
    });
    await t.asOwner.call(
      `mutation($p: ID!, $ids: [ID!]!) { reorderCustomFields(projectId: $p, ids: $ids) { id } }`,
      { p: t.projectId, ids: [own.id, shared.id] },
    );
    expect(await t.fields()).toMatchObject([
      { name: "Own", order: 0 },
      { name: "Shared", order: 1, types: ["epic"] },
    ]);
    expect(await t.fields(false, other.key)).toMatchObject([
      { name: "Shared", order: 0, types: [] },
    ]);
  });

  test("refuses a name the project already has", async () => {
    const t = await globalFixture();
    await t.add("Équipe");
    const shared = await t.create("equipe");
    expect(codeOf(await t.use(shared.id))).toBe("fields.errors.name-taken");
    const other = await t.create("Other");
    await t.use(other.id);
    const clash = await t.asOwner.attempt(
      `mutation($input: CreateCustomFieldInput!) { createCustomField(input: $input) { id } }`,
      { input: { projectId: t.projectId, name: "OTHER", kind: "text" } },
    );
    expect(codeOf(clash)).toBe("fields.errors.name-taken");
  });

  test("keeps values hidden after stopping, and shows them again", async () => {
    const t = await globalFixture();
    const shared = await t.used("Shared");
    const own = await t.add("Own");
    const issue = await t.make("One");
    await t.set(issue.id, [{ fieldId: shared.id, value: { text: "kept" } }]);
    await t.stop(shared.id);
    expect(await t.read(issue.key)).toEqual([]);
    expect(await t.fields()).toMatchObject([{ id: own.id, order: 0 }]);
    expect(codeOf(await t.stop(shared.id))).toBe("fields.errors.not-found");
    const types = await t.asOwner.attempt(SetTypes, {
      fieldId: shared.id,
      projectId: t.projectId,
      types: [],
    });
    expect(codeOf(types)).toBe("fields.errors.not-found");
    await t.use(shared.id);
    expect(await t.read(issue.key)).toMatchObject([{ text: "kept" }]);
  });

  test("refuses to change or archive a global field through a project", async () => {
    const t = await globalFixture();
    const shared = await t.used("Shared");
    const at = { id: shared.id, projectId: t.projectId };
    const renamed = await t.asOwner.attempt(UpdateField, {
      ...at,
      input: { name: "Mine" },
    });
    expect(codeOf(renamed)).toBe("fields.errors.global");
    expect(codeOf(await t.asOwner.attempt(ArchiveField, at))).toBe(
      "fields.errors.global",
    );
  });

  test("shows an archived field as archived, and holds its name", async () => {
    const t = await globalFixture();
    const shared = await t.used("Shared");
    await t.add("Own");
    await t.asOwner.call(ArchiveGlobal, { id: shared.id });
    expect(brief(await t.fields())).toEqual([["Own", false, 0]]);
    expect((await t.fields(true))[1]?.archivedAt).not.toBeNull();
    const clash = await t.asOwner.attempt(
      `mutation($input: CreateCustomFieldInput!) { createCustomField(input: $input) { id } }`,
      { input: { projectId: t.projectId, name: "shared", kind: "text" } },
    );
    expect(codeOf(clash)).toBe("fields.errors.name-taken");
    const other = await t.another("OTH");
    expect(codeOf(await t.use(shared.id, other.id))).toBe(
      "fields.errors.archived",
    );
    await t.asOwner.call(UnarchiveGlobal, { id: shared.id });
    expect(brief(await t.fields())).toEqual([
      ["Own", false, 0],
      ["Shared", true, 1],
    ]);
  });

  test("needs project:manage", async () => {
    const t = await globalFixture();
    const shared = await t.create("Shared");
    const member = await memberWith(
      kit,
      t.organisation.id,
      t.owner.token,
      "member",
    );
    const refused = await kit
      .client(member.token, { organisation: t.organisation.id })
      .attempt(UseGlobal, { fieldId: shared.id, projectId: t.projectId });
    expect(codeOf(refused)).toBe("auth.errors.forbidden");
  });
});

describe("making a project's field global", () => {
  test("keeps its id, values, types and place", async () => {
    const t = await globalFixture();
    await t.add("First");
    const own = await t.add("Team", "singleChoice", {
      options: ["Red"],
      types: ["task"],
    });
    const issue = await t.make("One");
    const value = { optionIds: [own.option("Red")] };
    await t.set(issue.id, [{ fieldId: own.id, value }]);
    const at = { id: own.id, projectId: t.projectId };
    const made = await t.asOwner.call<{ makeCustomFieldGlobal: object }>(
      MakeGlobal,
      at,
    );
    const expected = {
      id: own.id,
      global: true,
      types: ["task"],
      order: 1,
      projectId: t.projectId,
    };
    expect(made.makeCustomFieldGlobal).toMatchObject(expected);
    expect((await t.fields())[1]).toMatchObject(expected);
    expect(await t.read(issue.key)).toMatchObject([
      { fieldId: own.id, optionIds: [own.option("Red")] },
    ]);
    expect(await t.listed()).toMatchObject([
      { id: own.id, projects: [{ id: t.projectId }] },
    ]);
    const again = await t.asOwner.call<{ makeCustomFieldGlobal: object }>(
      MakeGlobal,
      at,
    );
    expect(again.makeCustomFieldGlobal).toMatchObject(expected);
  });

  test("refuses a taken name, an archived field and another project's", async () => {
    const t = await globalFixture();
    await t.create("Team");
    const own = await t.add("team");
    const make = (id: string, projectId = t.projectId) =>
      t.asOwner.attempt(MakeGlobal, { id, projectId });
    expect(codeOf(await make(own.id))).toBe("fields.errors.name-taken");
    const gone = await t.add("Gone");
    await t.asOwner.call(ArchiveField, {
      id: gone.id,
      projectId: t.projectId,
    });
    expect(codeOf(await make(gone.id))).toBe("fields.errors.archived");
    const other = await t.another("OTH");
    const free = await t.add("Free");
    expect(codeOf(await make(free.id, other.id))).toBe(
      "projects.errors.wrong-project",
    );
  });
});
