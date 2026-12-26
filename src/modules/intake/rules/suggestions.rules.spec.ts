import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { CustomFieldDocument } from "../../fields/public";
import type { RequestAnswer } from "../models";
import { suggestionsOf } from "./suggestions.rules";

const red = new ObjectId();
const blue = new ObjectId();

const field = (id: string, patch: object = {}) =>
  ({
    id,
    kind: "text",
    types: [],
    options: [],
    archivedAt: null,
    ...patch,
  }) as unknown as CustomFieldDocument;

const ids = new Map<string, ObjectId>();
// The same field id for the same name.
const fieldId = (name: string) => {
  const found = ids.get(name) ?? new ObjectId();
  ids.set(name, found);
  return found;
};
const named = (name: string, patch: object = {}) =>
  field(fieldId(name).toHexString(), patch);

const choice = (name: string, ...options: ObjectId[]) =>
  named(name, {
    kind: "multiChoice",
    options: options.map((one) => ({ id: one, label: "x" })),
  });

const answer = (fieldId: string, patch: object = {}) =>
  ({
    fieldId,
    kind: "text",
    text: "hello",
    number: null,
    date: null,
    options: [],
    ...patch,
  }) as unknown as RequestAnswer;

// One question each, mapped to one project field; a choice's options stand for
// the field's options of the same id.
const mapping = (links: Record<string, string>, ...options: ObjectId[]) =>
  Object.entries(links).map(([questionId, name]) => ({
    questionId,
    customFieldId: fieldId(name),
    options: options.map((one) => ({
      optionId: one.toHexString(),
      fieldOptionId: one,
    })),
  }));

const picked = (...ids: ObjectId[]) => ({
  kind: "multiChoice",
  text: null,
  options: ids.map((id) => ({ id: id.toHexString(), label: "x" })),
});

describe("suggestionsOf", () => {
  test("gives each answer as a value of its field, with the field's types", () => {
    const found = suggestionsOf([answer("a")], mapping({ a: "notes" }), [
      named("notes", { types: ["bug"] }),
    ]);
    expect(found).toEqual([
      {
        value: {
          fieldId: fieldId("notes").toHexString(),
          kind: "text",
          text: "hello",
        },
        issueTypes: ["bug"],
      },
    ]);
  });

  test("leaves out what the project no longer takes", () => {
    const answers = ["gone", "archived", "person", "kind", "unmapped"].map(
      (id) => answer(id),
    );
    const mappings = mapping({
      gone: "elsewhere",
      archived: "archived",
      person: "person",
      kind: "number",
    });
    const fields = [
      named("archived", { archivedAt: new Date() }),
      named("person", { kind: "person" }),
      named("number", { kind: "number" }),
    ];
    expect(suggestionsOf(answers, mappings, fields)).toEqual([]);
  });

  test("gives the paired options still there, in the field's order", () => {
    const green = new ObjectId();
    const mappings = mapping({ a: "colours" }, red, blue, green);
    const fields = [choice("colours", red, blue)];
    const all = answer("a", picked(blue, green, red));
    expect(suggestionsOf([all], mappings, fields)[0]?.value).toMatchObject({
      optionIds: [red.toHexString(), blue.toHexString()],
    });
    const unpaired = answer("a", picked(red));
    expect(
      suggestionsOf([unpaired], mapping({ a: "colours" }), fields),
    ).toEqual([]);
  });

  test("suggests a field once, from the first answer that fits", () => {
    const answers = [answer("a"), answer("b", { text: "again" })];
    const found = suggestionsOf(answers, mapping({ a: "notes", b: "notes" }), [
      named("notes"),
    ]);
    expect(found.map((one) => one.value.text)).toEqual(["hello"]);
  });
});
