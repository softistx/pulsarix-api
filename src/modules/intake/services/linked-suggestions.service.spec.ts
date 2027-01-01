import { describe, expect, test } from "bun:test";
import { createField, custom, SetMappings, teamOptions } from "~/form-sending";
import { en } from "~/forms";
import { CreateGlobal, UpdateGlobal, UseGlobal } from "~/global-fields";
import { goodReport, intakeKit } from "~/intake";
import { formsOf, giveForm } from "~/widget-forms";

const Suggested = `query($id: ID!) {
  clientReport(id: $id) {
    suggestedFieldValues { issueTypes value { fieldId text optionIds } }
  }
}`;

interface Suggestion {
  issueTypes: string[];
  value: { fieldId: string; text: string | null; optionIds: string[] | null };
}

// A form whose questions are linked to global fields: a choice the project
// uses, one it does not, one for bugs only, and one archived in the project.
async function world() {
  const kit = await intakeKit();
  const { asOwner, project } = kit;
  const projectId = project.id;
  const global = async (
    name: string,
    kind: string,
    used = true,
    types?: string[],
  ) => {
    const { createGlobalCustomField } = await asOwner.call<{
      createGlobalCustomField: { id: string; options: { id: string }[] };
    }>(CreateGlobal, {
      input: {
        name,
        kind,
        ...(kind === "singleChoice" && {
          options: teamOptions.map(({ label, colour }) => ({ label, colour })),
        }),
      },
    });
    const { id } = createGlobalCustomField;
    if (used) {
      await asOwner.call(UseGlobal, { fieldId: id, projectId, types });
    }
    return createGlobalCustomField;
  };
  const team = await global("Team", "singleChoice");
  const unused = await global("Unused", "text", false);
  const bugs = await global("Steps", "text", true, ["bug"]);
  const gone = await global("Gone", "text");
  const linked = (id: string, customFieldId: string) =>
    custom(id, "text", { customFieldId });
  const forms = formsOf(kit);
  const form = await forms.published(
    "Report",
    linked("team", team.id),
    linked("unused", unused.id),
    linked("steps", bugs.id),
    linked("gone", gone.id),
  );
  await giveForm(kit, form.id);
  const [red, blue] = team.options.map((option) => option.id) as [
    string,
    string,
  ];
  const send = async () => {
    const { body } = await kit.submit(
      goodReport({
        formVersionId: form.published.id,
        answers: [
          { fieldId: "team", optionIds: [blue] },
          { fieldId: "unused", text: "kept" },
          { fieldId: "steps", text: "click" },
          { fieldId: "gone", text: "late" },
        ],
      }),
    );
    const data = body?.data as unknown as {
      submitClientReport: { reportId: string };
    };
    return data.submitClientReport.reportId;
  };
  const id = await send();
  const suggested = async () =>
    (
      await asOwner.call<{
        clientReport: { suggestedFieldValues: Suggestion[] };
      }>(Suggested, { id })
    ).clientReport.suggestedFieldValues;
  const of = async (fieldId: string) =>
    (await suggested()).find((one) => one.value.fieldId === fieldId);
  return { kit, form, team, unused, bugs, gone, red, blue, suggested, of };
}

describe("the values suggested for linked questions", () => {
  test("fill the fields the project uses, with their types", async () => {
    const w = await world();
    expect((await w.of(w.team.id))?.value.optionIds).toEqual([w.blue]);
    expect((await w.of(w.bugs.id))?.issueTypes).toEqual(["bug"]);
    expect(await w.of(w.unused.id)).toBeUndefined();
  });

  test("leave out an archived field and a removed option", async () => {
    const w = await world();
    const { asOwner, project } = w.kit;
    await asOwner.call(
      `mutation($fieldId: ID!, $projectId: ID!) {
        stopUsingGlobalCustomField(fieldId: $fieldId, projectId: $projectId)
      }`,
      { fieldId: w.gone.id, projectId: project.id },
    );
    await asOwner.call(UpdateGlobal, {
      id: w.team.id,
      input: { options: [{ id: w.red, label: "Red", colour: "#ff0000" }] },
    });
    expect((await w.suggested()).map((one) => one.value.fieldId)).toEqual([
      w.bugs.id,
    ]);
  });

  test("give way to a mapping by hand", async () => {
    const w = await world();
    const { asOwner, project } = w.kit;
    const own = await createField(w.kit, "Own", "text");
    await asOwner.call(SetMappings, {
      projectId: project.id,
      formId: w.form.id,
      mappings: [{ questionId: "steps", customFieldId: own.id }],
    });
    expect((await w.of(own.id))?.value.text).toBe("click");
    expect(await w.of(w.bugs.id)).toBeUndefined();
    expect((await w.of(w.team.id))?.value.optionIds).toEqual([w.blue]);
  });

  test("follow the version sent, not the draft", async () => {
    const w = await world();
    const forms = formsOf(w.kit);
    const { form } = await w.kit.asOwner.call<{
      form: { id: string; version: number };
    }>(`query($id: ID!) { form(id: $id) { id version } }`, { id: w.form.id });
    await forms.save(form, {
      title: en("Contact us"),
      groups: [
        {
          id: "main",
          fields: [
            { id: "title", source: "title", required: true, labels: en("T") },
          ],
        },
      ],
    });
    expect((await w.of(w.team.id))?.value.optionIds).toEqual([w.blue]);
  });
});
