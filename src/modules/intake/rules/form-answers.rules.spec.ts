import { describe, expect, test } from "bun:test";
import type { FormDefinition, FormField } from "../../forms/public";
import { type AnsweredForm, answeredForm } from "./form-answers.rules";
import type { SubmittedReport } from "./submit-input.rules";

const field = (source: string, patch: Partial<FormField> = {}) =>
  ({
    id: source,
    source,
    customFieldId: null,
    customField: null,
    labels: [{ language: "en", label: source }],
    types: [],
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
    groups: [{ id: "main", title: [], types: [], fields }],
  } as unknown as FormDefinition,
  projectFields: new Map(),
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
