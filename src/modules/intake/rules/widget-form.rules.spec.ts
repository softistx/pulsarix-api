import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { CustomFieldDocument } from "../../fields/public";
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
  source,
  customFieldId: null,
  newField: null,
  customField: null,
  labels: [],
  helps: [],
  required: false,
  hidden: false,
  multiline: false,
  types: [],
  hostKey: null,
  choices: [],
  optionLabels: [],
  ...extra,
});

const [red, blue] = [new ObjectId(), new ObjectId()];

const projectField = (
  id: string,
  extra: Record<string, unknown> = {},
): CustomFieldDocument =>
  ({
    id,
    name: "Team",
    kind: "singleChoice",
    options: [
      { id: red, label: "Red", colour: "#ff0000" },
      { id: blue, label: "Blue", colour: "#0000ff" },
    ],
    archivedAt: null,
    ...extra,
  }) as unknown as CustomFieldDocument;

const definition = (...fields: FormField[]): FormDefinition => ({
  title: text("Contact", "Contact"),
  intro: text("Tell us"),
  thanks: [],
  groups: [{ id: "g", title: [], help: [], types: [], fields }],
});

const fieldsOf = (
  given: FormField[],
  projectFields: CustomFieldDocument[] = [],
  asked: "en" | "fr" = "fr",
) =>
  publicForm(definition(...given), projectFields, {
    asked,
    main: "en",
  }).groups.flatMap((group) => group.fields);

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
      [],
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
      types: [],
      hostKey: "subject",
      label: "Titre",
      help: "Short",
      choices: [],
    });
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
      { id: "minor", label: "Small", colour: null },
      { id: "blocking", label: "Bloquant", colour: null },
    ]);
  });

  test("a custom field is its project field today, under the form's labels", () => {
    const [team] = fieldsOf(
      [
        field("team", "custom", {
          customFieldId: "f1",
          optionLabels: [
            { id: red.toHexString(), labels: text("Crimson", "Carmin") },
            { id: new ObjectId().toHexString(), labels: text("Gone") },
          ],
        }),
      ],
      [projectField("f1")],
    );
    expect(team).toMatchObject({ kind: "singleChoice", label: "Team" });
    expect(team?.choices).toEqual([
      { id: red.toHexString(), label: "Carmin", colour: "#ff0000" },
      { id: blue.toHexString(), label: "Blue", colour: "#0000ff" },
    ]);
  });

  test("leaves out what cannot be asked, and the groups emptied by it", () => {
    const custom = (id: string) =>
      field(id, "custom", { customFieldId: id, labels: text(id) });
    const projectFields = [
      projectField("archived", { archivedAt: new Date() }),
      projectField("person", { kind: "person" }),
      projectField("empty", { options: [] }),
      projectField("kept", { kind: "text", options: [] }),
    ];
    const gone = ["archived", "missing", "person", "empty"].map(custom);
    expect(
      fieldsOf([...gone, custom("kept")], projectFields).map((f) => f.id),
    ).toEqual(["kept"]);
    const emptied = publicForm(definition(...gone), projectFields, {
      asked: "en",
      main: "en",
    });
    expect(emptied.groups).toEqual([]);
  });
});
