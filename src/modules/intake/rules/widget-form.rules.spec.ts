import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { FormDefinition, FormField } from "../../forms/public";
import { publicForm } from "./widget-form.rules";

const text = (en: string, fr?: string) => [
  { language: "en" as const, label: en },
  ...(fr ? [{ language: "fr" as const, label: fr }] : []),
];

const field = (
  id: string,
  source: FormField["source"],
  extra: Partial<FormField> = {},
): FormField => ({
  id,
  code: id,
  source,
  kind: null,
  options: [],
  labels: [],
  helps: [],
  required: false,
  hidden: false,
  multiline: false,
  width: "auto",
  condition: null,
  hostKey: null,
  choices: [],
  optionLabels: [],
  ...extra,
});

const [red, blue] = [new ObjectId(), new ObjectId()].map((id) =>
  id.toHexString(),
) as [string, string];

const teamOptions = [
  { id: red, code: "red", label: "Red", colour: "#ff0000" },
  { id: blue, code: "blue", label: "Blue", colour: "#0000ff" },
];

const definition = (...fields: FormField[]): FormDefinition => ({
  title: text("Contact", "Contact"),
  intro: text("Tell us"),
  thanks: [],
  groups: [{ id: "g", title: [], help: [], condition: null, fields }],
});

const fieldsOf = (given: FormField[], asked: "en" | "fr" = "fr") =>
  publicForm(definition(...given), { asked, main: "en" }).groups.flatMap(
    (group) => group.fields,
  );

describe("the form the widget reads", () => {
  test("texts in the language asked, else the main one", () => {
    const form = publicForm(
      definition(
        field("title", "title", {
          labels: text("Title", "Titre"),
          helps: text("Short"),
          hostKey: "subject",
        }),
      ),
      { asked: "fr", main: "en" },
    );
    expect(form).toMatchObject({
      title: "Contact",
      intro: "Tell us",
      thanks: null,
    });
    expect(form.groups[0]).toMatchObject({ title: null, help: null });
    expect(form.groups[0]?.fields[0]).toEqual({
      id: "title",
      source: "title",
      kind: null,
      required: false,
      hidden: false,
      multiline: false,
      width: "auto",
      code: "title",
      condition: null,
      types: [],
      hostKey: "subject",
      label: "Titre",
      help: "Short",
      choices: [],
    });
  });

  test("the width set, else auto for a version older than widths", () => {
    const { width: _, ...older } = field("old", "email");
    const fields = fieldsOf([
      field("title", "title", { width: "half" }),
      older as FormField,
    ]);
    expect(fields.map(({ width }) => width)).toEqual(["half", "auto"]);
  });

  test("type and impact: the listed choices, else all of them", () => {
    const [type, impact] = fieldsOf([
      field("type", "type"),
      field("impact", "impact", {
        choices: [
          { id: "minor", labels: text("Small") },
          { id: "blocking", labels: [] },
          { id: "gone", labels: text("Gone") },
        ],
      }),
    ]);
    expect(type?.choices.map((c) => [c.id, c.label])).toEqual([
      ["bug", "Problème"],
      ["question", "Question"],
      ["suggestion", "Suggestion"],
    ]);
    expect(impact?.choices).toEqual([
      { id: "minor", code: "minor", label: "Small", colour: null },
      { id: "blocking", code: "blocking", label: "Bloquant", colour: null },
    ]);
  });

  test("a custom question gives its own options, under the form's labels", () => {
    const [team] = fieldsOf([
      field("team", "custom", {
        kind: "singleChoice",
        options: teamOptions,
        labels: text("Team", "Équipe"),
        optionLabels: [
          { id: red, labels: text("Crimson", "Carmin") },
          { id: new ObjectId().toHexString(), labels: text("Gone") },
        ],
      }),
    ]);
    expect(team).toMatchObject({ kind: "singleChoice", label: "Équipe" });
    expect(team?.choices).toEqual([
      { id: red, code: "red", label: "Carmin", colour: "#ff0000" },
      { id: blue, code: "blue", label: "Blue", colour: "#0000ff" },
    ]);
  });

  test("gives the condition, and `types` for a limit on the type alone", () => {
    const rule = (question: string, values: string[]) => ({
      question,
      operator: "in" as const,
      values,
    });
    const limited = { match: "all" as const, rules: [rule("type", ["bug"])] };
    const both = {
      match: "all" as const,
      rules: [rule("type", ["bug"]), rule("team", ["red"])],
    };
    const fields = fieldsOf([
      field("email", "email", { condition: limited }),
      field("description", "description", { condition: both }),
    ]);
    expect(fields).toMatchObject([
      { condition: limited, types: ["bug"] },
      { condition: both, types: [] },
    ]);
  });

  test("leaves out what cannot be asked, and the groups emptied by it", () => {
    const custom = (id: string, kind: FormField["kind"]) =>
      field(id, "custom", { kind, labels: text(id) });
    const gone = [
      custom("unknown", null),
      custom("person", "person"),
      custom("empty", "singleChoice"),
    ];
    expect(
      fieldsOf([...gone, custom("kept", "text")]).map((f) => f.id),
    ).toEqual(["kept"]);
    const emptied = publicForm(definition(...gone), {
      asked: "en",
      main: "en",
    });
    expect(emptied.groups).toEqual([]);
  });
});
