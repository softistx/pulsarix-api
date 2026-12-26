import { en, fieldsOf } from "~/forms";
import { goodReport, type IntakeKit, intakeKit } from "~/intake";
import { formsOf, giveForm } from "~/widget-forms";

export const CreateField = `mutation($input: CreateCustomFieldInput!) {
  createCustomField(input: $input) { id options { id } }
}`;
export const UpdateField = `mutation($id: ID!, $projectId: ID!, $input: UpdateCustomFieldInput!) {
  updateCustomField(id: $id, projectId: $projectId, input: $input) { id }
}`;
export const ArchiveField = `mutation($id: ID!, $projectId: ID!) {
  archiveCustomField(id: $id, projectId: $projectId) { id }
}`;
export const FormAnswers = `query($id: ID!) {
  clientReport(id: $id) {
    form {
      formId versionId versionNumber name
      answers {
        fieldId source group label kind hidden fromHost text number date
        options { id label }
      }
    }
  }
}`;

type Field = { id: string; options: { id: string }[] };

export async function createField(
  kit: IntakeKit,
  name: string,
  kind: string,
  extra: Record<string, unknown> = {},
  projectId = kit.project.id,
) {
  const { createCustomField } = await kit.asOwner.call<{
    createCustomField: Field;
  }>(CreateField, { input: { projectId, name, kind, ...extra } });
  return createCustomField;
}

// A custom question, its kind and options its own.
export const custom = (
  id: string,
  kind: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  source: "custom",
  kind,
  labels: en(`Your ${id}`),
  ...extra,
});

export const teamOptions = [
  { id: "red", label: "Red", colour: "#ff0000" },
  { id: "blue", label: "Blue", colour: "#0000ff" },
];

export const SetMappings = `mutation($projectId: ID!, $formId: ID!, $mappings: [FormMappingInput!]!) {
  setFormMappings(projectId: $projectId, formId: $formId, mappings: $mappings) {
    id
  }
}`;

export const predefined = (
  source: string,
  extra: Record<string, unknown> = {},
) => ({ id: source, source, labels: en(source), ...extra });

// A kit whose key asks a published form of these fields: a required choice, a
// number, a date and a text hidden for the host page.
export async function sendingKit(extra: object[] = []) {
  const kit = await intakeKit();
  const team = await createField(kit, "Team", "singleChoice", {
    options: [
      { label: "Red", colour: "#ff0000" },
      { label: "Blue", colour: "#0000ff" },
    ],
  });
  const seats = await createField(kit, "Seats", "number");
  const since = await createField(kit, "Since", "date");
  const plan = await createField(kit, "Plan", "text");
  const forms = formsOf(kit);
  const form = await forms.published(
    "Report",
    custom("team", "singleChoice", { required: true, options: teamOptions }),
    custom("seats", "number"),
    custom("since", "date"),
    custom("plan", "text", { hidden: true, hostKey: "plan" }),
    ...extra,
  );
  const fieldRed = team.options[0]?.id as string;
  const fieldBlue = team.options[1]?.id as string;
  await kit.asOwner.call(SetMappings, {
    projectId: kit.project.id,
    formId: form.id,
    mappings: [
      {
        questionId: "team",
        customFieldId: team.id,
        options: [
          { optionId: "red", fieldOptionId: fieldRed },
          { optionId: "blue", fieldOptionId: fieldBlue },
        ],
      },
      { questionId: "seats", customFieldId: seats.id },
      { questionId: "since", customFieldId: since.id },
      { questionId: "plan", customFieldId: plan.id },
    ],
  });
  await giveForm(kit, form.id);
  const versionId = form.published.id;
  const red = "red";
  const blue = "blue";
  const clearIp = () =>
    (
      kit.limits as unknown as { intakeIpKey: { counts: Map<string, number> } }
    ).intakeIpKey.counts.clear();
  const send = async (
    answers: object[],
    input: Record<string, unknown> = {},
    version: string | null = versionId,
  ) => {
    clearIp();
    const { body } = await kit.submit(
      goodReport({
        ...(version && { formVersionId: version }),
        answers,
        ...input,
      }),
    );
    const data = body?.data as unknown as {
      submitClientReport: { reportId: string } | null;
    } | null;
    const issues = body?.errors?.[0]?.extensions?.["fields"] as
      | { path: string; code: string }[]
      | undefined;
    return { body, id: data?.submitClientReport?.reportId, issues };
  };
  const read = async (id: string) =>
    (
      await kit.asOwner.call<{
        clientReport: {
          form: {
            versionNumber: number;
            name: string;
            answers: Record<string, unknown>[];
          } | null;
        };
      }>(FormAnswers, { id })
    ).clientReport.form;
  return {
    kit,
    forms,
    form,
    fields: { team, seats, since, plan },
    fieldRed,
    fieldBlue,
    versionId,
    red,
    blue,
    send,
    read,
    fieldsOf,
  };
}
