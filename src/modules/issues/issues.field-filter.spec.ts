import { describe, expect, test } from "bun:test";
import { memberWith } from "~/auth";
import { fieldsFixture, kit, UpdateField } from "~/fields";
import { codeOf } from "~/http";
import { List, type Listing } from "~/issues";

type Fixture = Awaited<ReturnType<typeof fieldsFixture>>;

// Every page of a list, one title at a time unless `first` says more.
async function paged(t: Fixture, variables: object, first = 1) {
  const titles: string[] = [];
  let after: string | null = null;
  do {
    const page: Listing = await t.asOwner.call<Listing>(List, {
      projectId: t.project.id,
      ...variables,
      first,
      after,
    });
    titles.push(...page.issues.nodes.map((n) => n.title));
    after = page.issues.endCursor;
    if (!page.issues.hasNextPage) break;
  } while (after);
  return titles;
}

// Issues A to E; C and E have no value, B and D tie.
async function ranked(
  kind: string,
  values: (field: { option: (label: string) => string }) => unknown[],
  options?: string[],
) {
  const t = await fieldsFixture();
  const field = await t.add("Field", kind, { options });
  const [low, high] = values(field);
  for (const [title, value] of [
    ["A", high],
    ["B", low],
    ["C", null],
    ["D", low],
    ["E", null],
  ] as const) {
    const issue = await t.make(title);
    if (value) await t.set(issue.id, [{ fieldId: field.id, value }]);
  }
  const by = (direction: string) => ({
    sort: { field: "customField", fieldId: field.id, direction },
  });
  const where = (op: string, value?: unknown) =>
    t.titles({ fields: [{ fieldId: field.id, op, value }] });
  return { t, field, by, where, low, high };
}

async function expectOrder(t: Fixture, by: (d: string) => object) {
  const ascending = ["C", "E", "B", "D", "A"];
  expect(await paged(t, by("asc"))).toEqual(ascending);
  expect(await paged(t, by("asc"), 3)).toEqual(ascending);
  expect(await paged(t, by("desc"))).toEqual(ascending.toReversed());
}

describe("filtering and sorting by a custom field", () => {
  test("text", async () => {
    const { t, by, where } = await ranked("text", () => [
      { text: "alpha" },
      { text: "beta" },
    ]);
    expect(await where("eq", { text: "alpha" })).toEqual(["B", "D"]);
    expect(await where("eq", { text: "alp" })).toEqual([]);
    expect(await where("empty")).toEqual(["C", "E"]);
    await expectOrder(t, by);
  });

  test("number", async () => {
    const { t, by, where } = await ranked("number", () => [
      { number: -1 },
      { number: 10 },
    ]);
    expect(await where("eq", { number: 10 })).toEqual(["A"]);
    expect(await where("gt", { number: -1 })).toEqual(["A"]);
    expect(await where("lt", { number: 10 })).toEqual(["B", "D"]);
    expect(await where("empty")).toEqual(["C", "E"]);
    await expectOrder(t, by);
  });

  test("date", async () => {
    const early = "2026-01-01T00:00:00Z";
    const late = "2026-06-01T00:00:00Z";
    const { t, by, where } = await ranked("date", () => [
      { date: early },
      { date: late },
    ]);
    expect(await where("eq", { date: late })).toEqual(["A"]);
    expect(await where("gt", { date: early })).toEqual(["A"]);
    expect(await where("lt", { date: late })).toEqual(["B", "D"]);
    await expectOrder(t, by);
  });

  test("choices, ordered by the options' order", async () => {
    for (const kind of ["singleChoice", "multiChoice"]) {
      const { t, by, where, field } = await ranked(
        kind,
        (f) => [
          { optionIds: [f.option("zed")] },
          { optionIds: [f.option("abc")] },
        ],
        ["zed", "abc"],
      );
      const zed = field.option("zed");
      expect(await where("eq", { optionIds: [zed] })).toEqual(["B", "D"]);
      expect(
        await where("in", { optionIds: [zed, field.option("abc")] }),
      ).toEqual(["A", "B", "D"]);
      expect(await where("empty")).toEqual(["C", "E"]);
      await expectOrder(t, by);
      // Without "zed", its issues have no value.
      await t.asOwner.call(UpdateField, {
        id: field.id,
        projectId: t.project.id,
        input: {
          options: [
            { id: field.option("abc"), label: "abc", colour: "#336699" },
          ],
        },
      });
      expect(await where("empty")).toEqual(["B", "C", "D", "E"]);
      expect(await paged(t, by("asc"))).toEqual(["B", "C", "D", "E", "A"]);
    }
  });

  test("person", async () => {
    const t = await fieldsFixture();
    const field = await t.add("Reviewer", "person");
    const other = await memberWith(
      kit,
      t.organisation.id,
      t.owner.token,
      "member",
    );
    const a = await t.make("A");
    const b = await t.make("B");
    await t.make("C");
    for (const [issue, personId] of [
      [a, other.id],
      [b, t.owner.id],
    ] as const) {
      await t.set(issue.id, [{ fieldId: field.id, value: { personId } }]);
    }
    const where = (op: string, value?: unknown) =>
      t.titles({ fields: [{ fieldId: field.id, op, value }] });
    expect(await where("eq", { personIds: [other.id] })).toEqual(["A"]);
    expect(await where("in", { personIds: [other.id, t.owner.id] })).toEqual([
      "A",
      "B",
    ]);
    expect(await where("empty")).toEqual(["C"]);
    const byId = other.id < t.owner.id ? ["A", "B"] : ["B", "A"];
    expect(
      await paged(t, {
        sort: { field: "customField", fieldId: field.id, direction: "asc" },
      }),
    ).toEqual(["C", ...byId]);
  });

  test("filters are ANDed and a hidden value does not count", async () => {
    const t = await fieldsFixture();
    const size = await t.add("Size", "number", { types: ["bug"] });
    const note = await t.add("Note");
    const bug = await t.make("Bug", { type: "bug" });
    const moved = await t.make("Moved", { type: "bug" });
    for (const issue of [bug, moved]) {
      await t.set(issue.id, [
        { fieldId: size.id, value: { number: 5 } },
        { fieldId: note.id, value: { text: "n" } },
      ]);
    }
    await t.retype(moved.id, "task");
    const eq = { fieldId: size.id, op: "eq", value: { number: 5 } };
    const noted = { fieldId: note.id, op: "eq", value: { text: "n" } };
    expect(await t.titles({ fields: [eq, noted] })).toEqual(["Bug"]);
    expect(
      await t.titles({ fields: [{ fieldId: size.id, op: "empty" }, noted] }),
    ).toEqual(["Moved"]);
    expect(await t.titles({ types: ["task"], fields: [eq] })).toEqual([]);
    expect(
      await t.titles(undefined, {
        field: "customField",
        fieldId: size.id,
        direction: "asc",
      }),
    ).toEqual(["Moved", "Bug"]);
  });

  test("what makes no sense is refused", async () => {
    const t = await fieldsFixture();
    const text = await t.add("Text");
    const attempt = async (variables: object) =>
      codeOf(
        await t.asOwner.attempt(List, {
          projectId: t.project.id,
          ...variables,
        }),
      );
    const filter = (op: string, value?: unknown, fieldId = text.id) =>
      attempt({ filter: { fields: [{ fieldId, op, value }] } });
    const invalid = "fields.errors.value-invalid";
    expect(await filter("gt", { text: "a" })).toBe(invalid);
    expect(await filter("in", { text: "a" })).toBe(invalid);
    expect(await filter("eq")).toBe(invalid);
    expect(await filter("eq", { number: 1 })).toBe(invalid);
    expect(await filter("empty", { text: "a" })).toBe(invalid);
    expect(await filter("empty", undefined, t.project.id)).toBe(
      "fields.errors.not-found",
    );
    const bad = "validation.errors.invalid-input";
    expect(
      await attempt({ sort: { field: "customField", direction: "asc" } }),
    ).toBe(bad);
    expect(
      await attempt({
        sort: { field: "title", fieldId: text.id, direction: "asc" },
      }),
    ).toBe(bad);
    expect(
      await attempt({
        sort: { field: "customField", fieldId: text.id, direction: "asc" },
        after: "nope",
      }),
    ).toBe(bad);
  });
});
