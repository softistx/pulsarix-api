import { describe, expect, test } from "bun:test";
import type { FormDefinition, FormField } from "../../forms/public";
import { formContent, printedTexts } from "./form-template.rules";
import { MAX_LABEL } from "./templates.rules";

const words = {
  language: "fr",
  mainLanguage: "en",
  signature: "Signature",
  callouts: {
    info: "Information",
    warning: "Attention",
    important: "Important",
  },
};

const texts = (en: string, fr?: string) => [
  { language: "en", label: en },
  ...(fr ? [{ language: "fr", label: fr }] : []),
];

const field = (id: string, more: Partial<FormField> = {}): FormField => ({
  id,
  code: id,
  source: "custom",
  kind: "text",
  options: [],
  labels: texts(id),
  helps: [],
  required: false,
  hidden: false,
  multiline: false,
  width: "auto",
  span: null,
  newLine: false,
  condition: null,
  hostKey: null,
  choices: [],
  optionLabels: [],
  ...more,
});

const options = (...labels: string[]) =>
  labels.map((label, i) => ({ id: `o${i}`, code: `o${i}`, label, colour: "" }));

const definition = (...fields: FormField[]): FormDefinition => ({
  title: texts("Sheet", "Fiche"),
  intro: [],
  thanks: [],
  groups: [
    {
      id: "g",
      title: texts("You", "Vous"),
      help: [],
      condition: null,
      columns: null,
      mixedWidths: false,
      fields,
    },
  ],
});

const content = (...fields: FormField[]) =>
  formContent(definition(...fields), words);

const inputsOf = (one: FormField) =>
  content(one).sections[0]?.questions[0]?.inputs ?? [];

describe("formContent", () => {
  test("keeps a section holding only blocks, and drops an empty one", () => {
    const given = definition(field("q"));
    const [group] = given.groups;
    const note = {
      id: "note",
      kind: "text" as const,
      tone: null,
      texts: texts("Read this", "À lire"),
      condition: null,
    };
    given.groups = [
      { ...group, id: "only", fields: [], blocks: [note], order: ["note"] },
      { ...group, id: "empty", fields: [] },
    ] as FormDefinition["groups"];
    const made = formContent(given, words);
    expect(made.sections).toHaveLength(1);
    expect(made.sections[0]?.notes).toMatchObject([{ kind: "text" }]);
    expect(printedTexts(made)).toContain("À lire");
  });

  test("maps each source and kind to its field", () => {
    const cases: [Partial<FormField>, string][] = [
      [{ source: "title", kind: null }, "text"],
      [{ source: "email", kind: null }, "text"],
      [{ source: "description", kind: null, multiline: true }, "long_text"],
      [{ source: "description", kind: null }, "text"],
      [{ kind: "text" }, "text"],
      [{ kind: "text", multiline: true }, "long_text"],
      [{ kind: "number" }, "text"],
      [{ kind: "date" }, "date"],
      [{ kind: "singleChoice", options: options("A") }, "choice"],
      [{ source: "type", kind: null }, "choice"],
      [{ source: "impact", kind: null }, "choice"],
    ];
    for (const [more, kind] of cases) {
      expect(inputsOf(field("q", more))).toMatchObject([{ id: "q", kind }]);
    }
  });

  test("leaves out what takes no field, each with its reason", () => {
    const made = content(
      field("a", { hidden: true }),
      field("b", { source: "attachments", kind: null }),
      field("c", { kind: "person" }),
      field("d", { kind: "singleChoice" }),
      field("e", { kind: "multiChoice" }),
      field("f", { kind: null }),
    );
    expect(made.skipped.map((one) => [one.questionId, one.reason])).toEqual([
      ["a", "hidden"],
      ["b", "attachments"],
      ["c", "person"],
      ["d", "noChoices"],
      ["e", "noChoices"],
      ["f", "unsupported"],
    ]);
    expect(made.sections).toEqual([]);
  });

  test("offers one box per option of a multiple choice, none required", () => {
    const one = field("m", {
      kind: "multiChoice",
      required: true,
      options: options("Mail", "Phone"),
      optionLabels: [{ id: "o0", labels: texts("Mail", "Courriel") }],
    });
    expect(inputsOf(one)).toEqual([
      expect.objectContaining({
        id: "m_1",
        kind: "checkbox",
        caption: "Courriel",
        label: "m – Courriel",
        required: false,
      }),
      expect.objectContaining({ id: "m_2", caption: "Phone" }),
    ]);
    expect(content(one).sections[0]?.questions[0]?.marked).toBe(true);
  });

  test("keeps options trimmed, unique and capped", () => {
    const many = Array.from({ length: 60 }, (_, i) => `Option ${i}`);
    const one = field("s", {
      kind: "singleChoice",
      options: options(" A ", "A", "  ", ...many),
    });
    const [choice] = inputsOf(one);
    expect(choice?.options.slice(0, 2)).toEqual(["A", "Option 0"]);
    expect(choice?.options).toHaveLength(50);
  });

  test("offers the kept type choices in the language asked", () => {
    const [choice] = inputsOf(
      field("t", {
        source: "type",
        kind: null,
        choices: [{ id: "bug", labels: texts("Fault", "Panne") }],
      }),
    );
    expect(choice?.options).toEqual(["Panne"]);
  });

  test("does not require a conditional question, and names it", () => {
    const condition = {
      match: "all" as const,
      rules: [{ question: "type", operator: "in" as const, values: ["bug"] }],
    };
    const made = content(field("q", { required: true, condition }));
    expect(made.conditional).toEqual([{ questionId: "q", label: "q" }]);
    expect(made.sections[0]?.questions[0]).toMatchObject({
      marked: false,
      inputs: [{ required: false }],
    });
  });

  test("falls back to the main language and drops decorations", () => {
    const made = content(field("q", { labels: texts("Your  name 🙂\t©") }));
    expect(made.title).toBe("Fiche");
    expect(made.sections[0]?.questions[0]?.label).toBe("Your name ©");
    expect(printedTexts(made)).toContain("Your name ©");
  });

  test("prints an option whole when its field's label is cut", () => {
    const made = content(
      field("x", {
        kind: "multiChoice",
        labels: texts("y".repeat(MAX_LABEL)),
        options: options("Afternoon"),
      }),
    );
    expect(printedTexts(made)).toContain("Afternoon");
  });

  test("gives every field its own valid id and a short label", () => {
    const made = content(
      field("signature"),
      field("x", { kind: "multiChoice", options: options("A") }),
      field("x_1", { labels: texts("y".repeat(300)) }),
    );
    const inputs = [
      ...(made.sections[0]?.questions.flatMap((one) => one.inputs) ?? []),
      made.signature,
    ];
    const ids = inputs.map((one) => one.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const one of inputs) {
      expect(one.id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
      expect(one.label.length).toBeLessThanOrEqual(MAX_LABEL);
    }
  });
});
