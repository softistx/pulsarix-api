import { describe, expect, test } from "bun:test";
import type { FormDefinition, FormField } from "../../forms/public";
import { type Submission, shownFields } from "./form-shown.rules";
import type { SubmittedReport } from "./submit-input.rules";

const field = (id: string, patch: Partial<FormField> = {}) =>
  ({
    id,
    code: id,
    source: "custom",
    kind: "text",
    options: [],
    condition: null,
    ...patch,
  }) as unknown as FormField;

const filled = (question: string): FormField["condition"] => ({
  match: "all",
  rules: [{ question, operator: "filled", values: [] }],
});

const shown = (
  fields: FormField[],
  report: Partial<SubmittedReport>,
  patch: Partial<Submission> = {},
) => [
  ...shownFields({
    definition: {
      groups: [{ id: "main", condition: null, fields }],
    } as unknown as FormDefinition,
    report: report as SubmittedReport,
    identified: false,
    email: null,
    attachments: true,
    ...patch,
  }),
];

describe("shownFields", () => {
  test("reads a custom choice by its option codes", () => {
    const env = field("env", {
      kind: "singleChoice",
      options: [{ id: "o1", code: "prod", label: "P", colour: "#000000" }],
    });
    const more = field("more", {
      condition: {
        match: "all",
        rules: [{ question: "env", operator: "in", values: ["prod"] }],
      },
    });
    const answers = [{ fieldId: "env", optionIds: ["o1"] }];
    expect(shown([env, more], { answers })).toEqual(["env", "more"]);
    expect(shown([env, more], {})).toEqual(["env"]);
  });

  test("an identified reporter's e-mail and unwanted files are no answer", () => {
    const fields = [
      field("email", { source: "email" }),
      field("attachments", { source: "attachments" }),
      field("a", { condition: filled("email") }),
      field("b", { condition: filled("attachments") }),
    ];
    const report = { files: [{}] } as unknown as Partial<SubmittedReport>;
    const email = "a@example.com";
    expect(shown(fields, report, { email })).toHaveLength(4);
    expect(
      shown(fields, report, { email, identified: true, attachments: false }),
    ).toEqual(["email", "attachments"]);
  });
});
