import { describe, expect, test } from "bun:test";
import {
  ArchiveField,
  custom,
  FormAnswers,
  predefined,
  sendingKit,
} from "~/form-sending";
import { definitionInput, en } from "~/forms";
import { codeOfBody, goodReport, intakeKit } from "~/intake";
import { formsOf, giveForm } from "~/widget-forms";

describe("a request sent with a form", () => {
  test("keeps the answers as sent, in the form's order", async () => {
    const { send, read, red, form } = await sendingKit();
    const { id } = await send([
      { fieldId: "plan", text: "pro" },
      { fieldId: "since", date: "2026-01-02" },
      { fieldId: "seats", number: 12 },
      { fieldId: "team", optionIds: [red] },
    ]);
    const stored = await read(id as string);
    expect(stored).toMatchObject({
      formId: form.id,
      versionNumber: 1,
      name: "Report",
    });
    expect(stored?.answers).toMatchObject([
      { fieldId: "title", source: "title", kind: null, fromHost: false },
      { fieldId: "team", options: [{ id: red, label: "Red" }] },
      { fieldId: "seats", label: "Your seats", number: 12 },
      { fieldId: "since", date: "2026-01-02T00:00:00.000Z" },
      { fieldId: "plan", text: "pro", hidden: true, fromHost: true },
    ]);
  });

  test("refuses each bad answer, naming its path", async () => {
    const { send, red } = await sendingKit();
    const team = { fieldId: "team", optionIds: [red] };
    const refused = async (answers: object[]) => (await send(answers)).issues;
    const invalid = "validation.errors.invalid";
    expect(await refused([])).toMatchObject([
      { path: "answers.team", code: "validation.errors.required" },
    ]);
    expect(await refused([team, { fieldId: "nope", text: "x" }])).toMatchObject(
      [{ path: "answers.1", code: invalid }],
    );
    expect(await refused([team, team])).toMatchObject([
      { path: "answers.1", code: invalid },
    ]);
    expect(await refused([{ fieldId: "team" }])).toMatchObject([
      { path: "answers.0", code: "validation.errors.required" },
    ]);
    for (const answer of [
      { fieldId: "seats", text: "twelve" },
      { fieldId: "since", date: "yesterday" },
      { fieldId: "plan", number: 1 },
    ]) {
      expect(await refused([team, answer])).toMatchObject([
        { path: "answers.1", code: "fields.errors.value-invalid" },
      ]);
    }
    expect(
      await refused([{ fieldId: "team", optionIds: ["0".repeat(24)] }]),
    ).toMatchObject([
      { path: "answers.0", code: "fields.errors.option-not-found" },
    ]);
    expect(
      await refused([team, { fieldId: "title", text: "x" }]),
    ).toMatchObject([{ path: "answers.1", code: invalid }]);
  });

  test("takes an empty answer to an optional field as none", async () => {
    const { send, read, red } = await sendingKit();
    const { id } = await send([
      { fieldId: "team", optionIds: [red] },
      { fieldId: "seats" },
      { fieldId: "plan", text: "" },
    ]);
    const stored = await read(id as string);
    expect(stored?.answers).toHaveLength(2);
    expect(stored?.answers).toMatchObject([
      { fieldId: "title" },
      { fieldId: "team" },
    ]);
  });

  test("refuses answers naming no version, and another project's version", async () => {
    const { kit, send } = await sendingKit();
    expect((await send([], {}, null)).issues).toMatchObject([
      { path: "formVersionId", code: "validation.errors.required" },
    ]);
    const { createProject } = await kit.asOwner.call<{
      createProject: { id: string };
    }>(
      `mutation($input: CreateProjectInput!) { createProject(input: $input) { id } }`,
      { input: { key: "XYZ", name: "Other" } },
    );
    const other = await formsOf(kit, createProject.id).published("Other");
    for (const version of [other.published.id, "0".repeat(24), "nope"]) {
      expect((await send([], {}, version)).issues).toMatchObject([
        { path: "formVersionId", code: "forms.errors.not-found" },
      ]);
    }
  });

  test("accepts an older version and another form of the key", async () => {
    const { kit, forms, form, send, read } = await sendingKit();
    const next = await forms.publish(await forms.save(form, definitionInput()));
    expect(next.published.id).not.toBe(form.published.id);
    const older = await send([], {}, form.published.id);
    expect(older.issues).toMatchObject([{ path: "answers.team" }]);
    const second = await formsOf(kit).published("Second");
    await giveForm(kit, [form.id, second.id]);
    const { id } = await send([], {}, second.published.id);
    expect((await read(id as string))?.name).toBe("Second");
  });

  test("reads an option as the version the reporter had open has it", async () => {
    const { forms, form, send, read, blue } = await sendingKit();
    const next = await forms.publish(
      await forms.save(
        form,
        definitionInput(
          custom("team", "singleChoice", {
            options: [{ id: "red", label: "Crimson", colour: "#ff0000" }],
          }),
        ),
      ),
    );
    const answers = [{ fieldId: "team", optionIds: [blue] }];
    const { id } = await send(answers);
    expect((await read(id as string))?.answers[1]).toMatchObject({
      options: [{ id: blue, label: "Blue" }],
    });
    expect((await send(answers, {}, next.published.id)).issues).toMatchObject([
      { path: "answers.0", code: "fields.errors.option-not-found" },
    ]);
  });

  test("still requires a question whose mapped field is archived", async () => {
    const { kit, send, read, fields, red } = await sendingKit();
    await kit.asOwner.call(ArchiveField, {
      id: fields.team.id,
      projectId: kit.project.id,
    });
    expect((await send([])).issues).toMatchObject([{ path: "answers.team" }]);
    const { id } = await send([{ fieldId: "team", optionIds: [red] }]);
    expect((await read(id as string))?.answers[1]).toMatchObject({
      fieldId: "team",
      options: [{ id: red, label: "Red" }],
    });
  });

  test("asks and keeps a field only for the request's type", async () => {
    const kit = await intakeKit();
    const form = await formsOf(kit).published(
      "Report",
      predefined("type", {
        choices: [
          { id: "bug", labels: en("Bug") },
          { id: "suggestion", labels: en("Idea") },
        ],
      }),
      custom("why", "text", { required: true, types: ["bug"] }),
    );
    await giveForm(kit, form.id);
    const sent = async (type: string, answers: object[]) => {
      const { body } = await kit.submit(
        goodReport({ type, answers, formVersionId: form.published.id }),
      );
      return body;
    };
    expect(codeOfBody(await sent("bug", []))).toBe(
      "validation.errors.invalid-input",
    );
    const idea = await sent("suggestion", [
      { fieldId: "why", text: "dropped" },
    ]);
    const data = idea?.data as unknown as {
      submitClientReport: { reportId: string };
    };
    const { reportId } = data.submitClientReport;
    const { clientReport } = await kit.asOwner.call<{
      clientReport: { form: { answers: { fieldId: string }[] } };
    }>(FormAnswers, { id: reportId });
    expect(clientReport.form.answers.map((a) => a.fieldId)).toEqual([
      "title",
      "type",
    ]);
  });

  test("changes nothing for a widget that knows no form", async () => {
    const { kit, read } = await sendingKit();
    const { body } = await kit.submit(goodReport());
    const data = body?.data as unknown as {
      submitClientReport: { reportId: string };
    };
    expect(await read(data.submitClientReport.reportId)).toBeNull();
  });
});
