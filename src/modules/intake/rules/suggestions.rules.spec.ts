import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { CustomFieldDocument } from "../../fields/public";
import type { FormDefinition } from "../../forms/public";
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

const choice = (id: string, ...options: ObjectId[]) =>
  field(id, {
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

// One form field, asked into one project field each.
const definition = (links: Record<string, string>) =>
  ({
    groups: [
      {
        fields: Object.entries(links).map(([id, customFieldId]) => ({
          id,
          customFieldId,
        })),
      },
    ],
  }) as unknown as FormDefinition;

const picked = (...ids: ObjectId[]) => ({
  kind: "multiChoice",
  text: null,
  options: ids.map((id) => ({ id: id.toHexString(), label: "x" })),
});

describe("suggestionsOf", () => {
  test("gives each answer as a value of its field, with the field's types", () => {
    const found = suggestionsOf([answer("a")], definition({ a: "notes" }), [
      field("notes", { types: ["bug"] }),
    ]);
    expect(found).toEqual([
      {
        value: { fieldId: "notes", kind: "text", text: "hello" },
        issueTypes: ["bug"],
      },
    ]);
  });

  test("leaves out what the project no longer takes", () => {
    const answers = ["gone", "archived", "person", "kind", "unasked"].map(
      (id) => answer(id),
    );
    const links = definition({
      gone: "elsewhere",
      archived: "archived",
      person: "person",
      kind: "number",
    });
    const fields = [
      field("archived", { archivedAt: new Date() }),
      field("person", { kind: "person" }),
      field("number", { kind: "number" }),
    ];
    expect(suggestionsOf(answers, links, fields)).toEqual([]);
  });

  test("keeps the options still there, in the field's order", () => {
    const links = definition({ a: "colours" });
    const fields = [choice("colours", red, blue)];
    const all = answer("a", picked(blue, new ObjectId(), red));
    expect(suggestionsOf([all], links, fields)[0]?.value).toMatchObject({
      optionIds: [red.toHexString(), blue.toHexString()],
    });
    const removed = answer("a", picked(new ObjectId()));
    expect(suggestionsOf([removed], links, fields)).toEqual([]);
  });

  test("suggests a field once, from the first answer that fits", () => {
    const answers = [answer("a"), answer("b", { text: "again" })];
    const found = suggestionsOf(
      answers,
      definition({ a: "notes", b: "notes" }),
      [field("notes")],
    );
    expect(found.map((one) => one.value.text)).toEqual(["hello"]);
  });
});
