import { describe, expect, test } from "bun:test";
import { memberWith } from "~/auth";
import { kit } from "~/fields";
import {
  ArchiveGlobal,
  CreateGlobal,
  globalFixture,
  ListGlobal,
  UnarchiveGlobal,
  UpdateGlobal,
} from "~/global-fields";
import { codeOf } from "~/http";

const en = (label: string | null) => ({ language: "en", label });
const fr = (label: string | null) => ({ language: "fr", label });

describe("the organisation's global fields", () => {
  test("creates, changes and lists them, with their texts", async () => {
    const t = await globalFixture();
    const field = await t.create(" Team ", "singleChoice", {
      options: [{ label: "Red", colour: "#ff0000" }],
      labels: [en("Which team?"), fr("Quelle équipe ?")],
      helps: [en("Pick one")],
    });
    expect(field).toMatchObject({
      name: "Team",
      helps: [en("Pick one")],
      projects: [],
    });
    await t.asOwner.call(UpdateGlobal, {
      id: field.id,
      input: { name: "Squad", labels: [fr(null)] },
    });
    expect(await t.listed()).toMatchObject([
      { name: "Squad", labels: [en("Which team?")], helps: [en("Pick one")] },
    ]);
  });

  test("refuses a taken name, a blank one and a doubled language", async () => {
    const t = await globalFixture();
    await t.create("Équipe");
    const create = (name: string, more: object = {}) =>
      t.asOwner.attempt(CreateGlobal, {
        input: { name, kind: "text", ...more },
      });
    expect(codeOf(await create("equipe"))).toBe("fields.errors.name-taken");
    expect(codeOf(await create("  "))).toBe("validation.errors.invalid-input");
    expect(codeOf(await create("Two", { labels: [en("a"), en("b")] }))).toBe(
      "validation.errors.invalid-input",
    );
  });

  test("refuses a rename that collides in a project using the field", async () => {
    const t = await globalFixture();
    const other = await t.another("OTH");
    const shared = await t.used("Shared");
    await t.use(shared.id, other.id);
    await t.add("Taken");
    const rename = (name: string) =>
      t.asOwner.attempt(UpdateGlobal, { id: shared.id, input: { name } });
    expect(codeOf(await rename("taken"))).toBe("fields.errors.name-taken");
    await t.create("Elsewhere");
    expect(codeOf(await rename("elsewhere"))).toBe("fields.errors.name-taken");
    expect(codeOf(await rename("SHARED"))).toBeUndefined();
  });

  test("archives and brings back", async () => {
    const t = await globalFixture();
    const field = await t.create("Old");
    await t.asOwner.call(ArchiveGlobal, { id: field.id });
    expect(await t.listed()).toEqual([]);
    expect(await t.listed(true)).toMatchObject([{ id: field.id }]);
    const renamed = await t.asOwner.attempt(UpdateGlobal, {
      id: field.id,
      input: { name: "New" },
    });
    expect(codeOf(renamed)).toBe("fields.errors.archived");
    await t.asOwner.call(UnarchiveGlobal, { id: field.id });
    expect(await t.listed()).toMatchObject([{ archivedAt: null }]);
  });

  test("needs organisation:manage to write, project:manage to list", async () => {
    const t = await globalFixture();
    const member = await memberWith(
      kit,
      t.organisation.id,
      t.owner.token,
      "member",
    );
    const asMember = kit.client(member.token, {
      organisation: t.organisation.id,
    });
    const created = await asMember.attempt(CreateGlobal, {
      input: { name: "Mine", kind: "text" },
    });
    expect(codeOf(created)).toBe("auth.errors.forbidden");
    expect(codeOf(await asMember.attempt(ListGlobal))).toBe(
      "auth.errors.forbidden",
    );
  });

  test("never reaches another organisation's field", async () => {
    const first = await globalFixture();
    const second = await globalFixture();
    const field = await first.create("Private");
    expect(await second.listed(true)).toEqual([]);
    expect(codeOf(await second.use(field.id))).toBe("fields.errors.not-found");
    const renamed = await second.asOwner.attempt(UpdateGlobal, {
      id: field.id,
      input: { name: "Mine" },
    });
    expect(codeOf(renamed)).toBe("fields.errors.not-found");
  });

  test("holds 100 active global fields, and 50 fields in a project", async () => {
    const t = await globalFixture();
    const made: string[] = [];
    for (let i = 0; i < 100; i++) made.push((await t.create(`G${i}`)).id);
    const over = await t.asOwner.attempt(CreateGlobal, {
      input: { name: "Over", kind: "text" },
    });
    expect(codeOf(over)).toBe("fields.errors.too-many");
    await t.add("Own");
    for (const id of made.slice(0, 49)) await t.use(id);
    await t.asOwner.call(ArchiveGlobal, { id: made[0] });
    expect(codeOf(await t.use(made[49] as string))).toBe(
      "fields.errors.too-many",
    );
    const own = await t.asOwner.attempt(
      `mutation($input: CreateCustomFieldInput!) { createCustomField(input: $input) { id } }`,
      { input: { projectId: t.projectId, name: "More", kind: "text" } },
    );
    expect(codeOf(own)).toBe("fields.errors.too-many");
  }, 120_000);
});
