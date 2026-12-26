import { describe, expect, test } from "bun:test";
import type { FormDefinition, FormField } from "../../forms/public";
import { type AnsweredForm, answeredForm } from "./form-answers.rules";
import type { SubmittedReport } from "./submit-input.rules";

const field = (source: string, patch: Partial<FormField> = {}) =>
  ({
    id: source,
    code: patch.id ?? source,
    source,
    kind: null,
    options: [],
    labels: [{ language: "en", label: source }],
    condition: null,
    choices: [],
    optionLabels: [],
    required: true,
    hidden: false,
    ...patch,
  }) as unknown as FormField;

const form = (
  fields: FormField[],
  report: Partial<SubmittedReport> = {},
  patch: Partial<AnsweredForm> = {},
): AnsweredForm => ({
  definition: {
    groups: [{ id: "main", title: [], condition: null, fields }],
  } as unknown as FormDefinition,
  asked: "fr",
  main: "en",
  report: { description: "", ...report } as SubmittedReport,
  identified: false,
  email: null,
  attachments: true,
  ...patch,
});

const every = ["description", "type", "impact", "email", "attachments"];

describe("the predefined fields of a form", () => {
  test("are required, each at its own input", () => {
    const { issues } = answeredForm(form(every.map((s) => field(s))));
    expect(issues.map((issue) => issue.path)).toEqual([
      "description",
      "type",
      "impact",
      "email",
      "files",
    ]);
  });

  test("e-mail of a signed-in reporter and files of a key without are not", () => {
    const fields = [field("email"), field("attachments")];
    const patch = { identified: true, attachments: false };
    expect(answeredForm(form(fields, {}, patch)).issues).toEqual([]);
  });

  test("keep their label only, in the asked language or the main one", () => {
    const sent = { description: "Broken" };
    const { answers } = answeredForm(form([field("description")], sent));
    expect(answers).toMatchObject([
      { label: "description", kind: null, text: null, fromHost: false },
    ]);
  });

  test("refuse a type the form does not offer", () => {
    const only = field("type", { choices: [{ id: "idea", labels: [] }] });
    const { issues } = answeredForm(form([only], { type: "bug" }));
    expect(issues).toMatchObject([
      { path: "type", code: "validation.errors.invalid" },
    ]);
  });
});

describe("the custom questions of a form", () => {
  const colours = field("custom", {
    id: "colours",
    kind: "multiChoice",
    options: [
      { id: "a", code: "red", label: "Red", colour: "#ff0000" },
      { id: "b", code: "blue", label: "Blue", colour: "#0000ff" },
    ],
    optionLabels: [{ id: "b", labels: [{ language: "fr", label: "Bleu" }] }],
  });
  const answered = (optionIds: string[]) =>
    answeredForm(
      form([colours], { answers: [{ fieldId: "colours", optionIds }] }),
    );

  test("take their own options, in their order, whatever their ids are", () => {
    const { answers, issues } = answered(["b", "a"]);
    expect(issues).toEqual([]);
    expect(answers[0]).toMatchObject({
      kind: "multiChoice",
      options: [
        { id: "a", label: "Red" },
        { id: "b", label: "Bleu" },
      ],
    });
  });

  test("refuse an option the question does not have", () => {
    const { issues } = answered(["gone"]);
    expect(issues.map((issue) => issue.path)).toEqual(["answers.0"]);
  });
});

describe("the questions a condition hides", () => {
  const when = (question: string, values: string[]) => ({
    match: "all" as const,
    rules: [{ question, operator: "in" as const, values }],
  });
  const team = field("custom", {
    id: "team",
    kind: "singleChoice",
    options: [{ id: "a", code: "red", label: "Red", colour: "#ff0000" }],
  });
  const why = field("custom", {
    id: "why",
    kind: "text",
    condition: when("team", ["red"]),
  });
  const description = field("description", {
    condition: when("why", ["x"]),
  });

  test("are not required, and what is sent for them is dropped", () => {
    const answers = [{ fieldId: "why", text: "stale" }];
    const fields = [{ ...team, required: false }, why, description];
    const sent = { answers, description: "old widget" };
    expect(answeredForm(form(fields, sent))).toEqual({
      answers: [],
      issues: [],
      unasked: ["description"],
    });
  });

  test("are required once shown, by the chosen option's code", () => {
    const sent = { answers: [{ fieldId: "team", optionIds: ["a"] }] };
    const { issues } = answeredForm(form([team, why], sent));
    expect(issues).toMatchObject([
      { path: "answers.why", code: "validation.errors.required" },
    ]);
  });
});
