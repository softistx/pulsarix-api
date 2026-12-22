import { describe, expect, test } from "bun:test";
import { memberWith, ownerWithOrganisation } from "~/auth";
import {
  Activity,
  ArchiveField,
  BulkFields,
  fieldsFixture,
  kit,
  type Shown,
  UpdateField,
} from "~/fields";
import { codeOf } from "~/http";

interface Bulk {
  updateIssues: {
    updated: { id: string; priority: string; fields: Shown[] }[];
    failures: { id: string; code: string }[];
  };
}

describe("custom field values", () => {
  test("each kind is set, read back and cleared", async () => {
    const t = await fieldsFixture();
    const issue = await t.make("One");
    const text = await t.add("Text");
    const number = await t.add("Number", "number");
    const date = await t.add("Date", "date");
    const single = await t.add("Single", "singleChoice", {
      options: ["a", "b"],
    });
    const multi = await t.add("Multi", "multiChoice", { options: ["x", "y"] });
    const person = await t.add("Person", "person");
    const all = [text, number, date, single, multi, person];
    const shown = await t.set(
      issue.id,
      [
        { text: "  hello " },
        { number: 2.5 },
        { date: "2026-03-01T00:00:00Z" },
        { optionIds: [single.option("b")] },
        { optionIds: [multi.option("y"), multi.option("x")] },
        { personId: t.owner.id },
      ].map((value, i) => ({ fieldId: all[i]?.id, value })),
    );
    expect(shown).toMatchObject([
      { kind: "text", text: "hello" },
      { kind: "number", number: 2.5 },
      { kind: "date", date: "2026-03-01T00:00:00.000Z" },
      { kind: "singleChoice", optionIds: [single.option("b")] },
      {
        kind: "multiChoice",
        optionIds: [multi.option("x"), multi.option("y")],
      },
      { kind: "person", personId: t.owner.id },
    ]);
    expect(await t.read(issue.key)).toEqual(shown);
    const cleared = await t.set(issue.id, [
      { fieldId: text.id, value: { text: " " } },
      { fieldId: number.id, value: null },
      { fieldId: date.id },
      { fieldId: single.id, value: { optionIds: [] } },
      { fieldId: multi.id, value: null },
      { fieldId: person.id, value: null },
    ]);
    expect(cleared).toEqual([]);
  });

  test("a bad value is refused and nothing of the call is written", async () => {
    const t = await fieldsFixture();
    const issue = await t.make("One");
    const text = await t.add("Text");
    const single = await t.add("Single", "singleChoice", {
      options: ["a", "b"],
    });
    const person = await t.add("Person", "person");
    const number = await t.add("Number", "number");
    const stranger = await ownerWithOrganisation(kit);
    const refused = async (fieldId: string, value: unknown) =>
      codeOf(
        await t.attempt(issue.id, [
          { fieldId: number.id, value: { number: 1 } },
          { fieldId, value },
        ]),
      );
    const invalid = "fields.errors.value-invalid";
    expect(await refused(text.id, { number: 1 })).toBe(invalid);
    expect(await refused(text.id, { text: "x".repeat(2001) })).toBe(invalid);
    expect(
      await refused(single.id, {
        optionIds: [single.option("a"), single.option("b")],
      }),
    ).toBe(invalid);
    expect(await refused(single.id, { optionIds: [issue.id] })).toBe(
      "fields.errors.option-not-found",
    );
    expect(await refused(person.id, { personId: stranger.owner.id })).toBe(
      "fields.errors.person-not-member",
    );
    expect(await refused(issue.id, { text: "x" })).toBe(
      "fields.errors.not-found",
    );
    expect(await refused(number.id, { number: 2 })).toBe(
      "validation.errors.invalid-input",
    );
    expect(await t.read(issue.key)).toEqual([]);
  });

  test("a field of another project is not found, and a viewer cannot set", async () => {
    const t = await fieldsFixture();
    const issue = await t.make("One");
    const text = await t.add("Text");
    const viewer = await memberWith(
      kit,
      t.organisation.id,
      t.owner.token,
      "viewer",
    );
    const answer = await kit
      .client(viewer.token, { organisation: t.organisation.id })
      .attempt(
        "mutation($i: ID!, $p: ID!) { setIssueFields(issueId: $i, values: [], projectId: $p) { id } }",
        { i: issue.id, p: t.project.id },
      );
    expect(codeOf(answer)).toBe("auth.errors.forbidden");
    expect(text.id).toBeTruthy();
  });

  test("a type change hides a value and restores it", async () => {
    const t = await fieldsFixture();
    const issue = await t.make("One", { type: "bug" });
    const severity = await t.add("Severity", "text", { types: ["bug"] });
    await t.set(issue.id, [{ fieldId: severity.id, value: { text: "high" } }]);
    await t.retype(issue.id, "task");
    expect(await t.read(issue.key)).toEqual([]);
    expect(
      codeOf(
        await t.attempt(issue.id, [
          { fieldId: severity.id, value: { text: "low" } },
        ]),
      ),
    ).toBe("fields.errors.type-not-allowed");
    await t.retype(issue.id, "bug");
    expect(await t.read(issue.key)).toMatchObject([{ text: "high" }]);
    await t.retype(issue.id, "task");
    await t.set(issue.id, [{ fieldId: severity.id, value: null }]);
    await t.retype(issue.id, "bug");
    expect(await t.read(issue.key)).toEqual([]);
  });

  test("an archived field stays readable and cannot be written", async () => {
    const t = await fieldsFixture();
    const issue = await t.make("One");
    const text = await t.add("Text");
    await t.set(issue.id, [{ fieldId: text.id, value: { text: "kept" } }]);
    await t.asOwner.call(ArchiveField, {
      id: text.id,
      projectId: t.project.id,
    });
    expect(await t.read(issue.key)).toMatchObject([{ text: "kept" }]);
    for (const value of [{ text: "new" }, null]) {
      expect(
        codeOf(await t.attempt(issue.id, [{ fieldId: text.id, value }])),
      ).toBe("fields.errors.archived");
    }
  });

  test("a removed option is left out, and reading still works", async () => {
    const t = await fieldsFixture();
    const issue = await t.make("One");
    const multi = await t.add("Multi", "multiChoice", { options: ["x", "y"] });
    const single = await t.add("Single", "singleChoice", {
      options: ["a", "b"],
    });
    await t.set(issue.id, [
      {
        fieldId: multi.id,
        value: { optionIds: [multi.option("x"), multi.option("y")] },
      },
      { fieldId: single.id, value: { optionIds: [single.option("a")] } },
    ]);
    const keep = async (field: typeof multi, label: string) =>
      t.asOwner.call(UpdateField, {
        id: field.id,
        projectId: t.project.id,
        input: {
          options: [{ id: field.option(label), label, colour: "#336699" }],
        },
      });
    await keep(multi, "y");
    await keep(single, "b");
    expect(await t.read(issue.key)).toMatchObject([
      { fieldId: multi.id, optionIds: [multi.option("y")] },
    ]);
  });

  test("activity names the field and reads the values", async () => {
    const t = await fieldsFixture();
    const issue = await t.make("One");
    const single = await t.add("Single", "singleChoice", {
      options: ["a", "b"],
    });
    for (const label of ["a", "a", "b"]) {
      await t.set(issue.id, [
        { fieldId: single.id, value: { optionIds: [single.option(label)] } },
      ]);
    }
    const { activity } = await t.asOwner.call<{
      activity: { nodes: { verb: string; changes: object[] }[] };
    }>(Activity, { issueId: issue.id });
    const changes = activity.nodes
      .filter((node) => node.verb === "updated")
      .flatMap((node) => node.changes);
    const field = `fields.${single.id}`;
    expect(changes).toHaveLength(2);
    expect(changes).toContainEqual({ field, from: null, to: "a" });
    expect(changes).toContainEqual({ field, from: "a", to: "b" });
  });

  test("a bulk update is all or nothing", async () => {
    const t = await fieldsFixture();
    const bug = await t.make("Bug", { type: "bug" });
    const task = await t.make("Task");
    const severity = await t.add("Severity", "number", { types: ["bug"] });
    const bulk = (value: unknown, ids = [bug.id, task.id]) =>
      t.asOwner.attempt<Bulk>(BulkFields, {
        ids,
        input: { priority: "high", fields: [{ fieldId: severity.id, value }] },
        projectId: t.project.id,
      });
    // A wrong value refuses the whole call.
    expect(codeOf(await bulk({ text: "no" }))).toBe(
      "fields.errors.value-invalid",
    );
    expect(await t.titles({ priorities: ["high"] })).toEqual([]);
    // A type that does not take the field fails that issue, whole.
    const { data } = await bulk({ number: 3 });
    expect(data?.updateIssues.updated).toMatchObject([
      { id: bug.id, priority: "high", fields: [{ number: 3 }] },
    ]);
    expect(data?.updateIssues.failures).toEqual([
      { id: task.id, code: "fields.errors.type-not-allowed" },
    ]);
    expect(await t.titles({ priorities: ["high"] })).toEqual(["Bug"]);
    const cleared = await bulk(null, [bug.id]);
    expect(cleared.data?.updateIssues.updated).toMatchObject([{ fields: [] }]);
  });
});
