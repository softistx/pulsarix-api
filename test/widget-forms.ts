import { definitionInput, en, type Form, LINK_FORM_MUTATION } from "~/forms";
import type { IntakeKit } from "~/intake";

export const CREATE_KEY_MUTATION = `mutation($input: CreateWidgetKeyInput!) {
  createWidgetKey(input: $input) { id publicKey formId }
}`;
export const UPDATE_KEY_MUTATION = `mutation($id: ID!, $projectId: ID!, $input: UpdateWidgetKeyInput!) {
  updateWidgetKey(id: $id, projectId: $projectId, input: $input) { id label formId }
}`;

const CreateForm = `mutation($input: CreateFormInput!) {
  createForm(input: $input) { id version }
}`;
const SaveDraft = `mutation($id: ID!, $input: SaveFormDraftInput!) {
  saveFormDraft(id: $id, input: $input) { id version }
}`;
const Publish = `mutation($id: ID!) {
  publishForm(id: $id) { id version published { id } }
}`;

type Stored = Pick<Form, "id" | "version">;

// The forms of the kit's project, and its key pointed at one.
export function formsOf(kit: IntakeKit, projectId = kit.project.id) {
  const { asOwner } = kit;
  // A form of the organisation, linked to the project.
  const create = async (name: string) => {
    const { createForm } = await asOwner.call<{ createForm: Stored }>(
      CreateForm,
      { input: { name, preset: "minimal", mainLanguage: "en" } },
    );
    await asOwner.call(LINK_FORM_MUTATION, {
      projectId,
      formId: createForm.id,
    });
    return createForm;
  };
  const save = async (form: Stored, definition: object) =>
    (
      await asOwner.call<{ saveFormDraft: Stored }>(SaveDraft, {
        id: form.id,
        input: { version: form.version, definition },
      })
    ).saveFormDraft;
  const publish = async (form: Stored) =>
    (
      await asOwner.call<{
        publishForm: Stored & { published: { id: string } };
      }>(Publish, { id: form.id })
    ).publishForm;
  // A published form: the title field and the fields given.
  const published = async (name: string, ...fields: object[]) =>
    publish(
      await save(await create(name), {
        ...definitionInput(...fields),
        intro: en("Tell us"),
      }),
    );
  return { create, save, publish, published };
}

// The kit's key given a form (or the built-in one, with null).
export const giveForm = (
  kit: IntakeKit,
  formId: string | null | undefined,
  extra: Record<string, unknown> = {},
) =>
  kit.asOwner.attempt<{
    updateWidgetKey: { id: string; formId: string | null };
  }>(UPDATE_KEY_MUTATION, {
    id: kit.key.id,
    projectId: kit.project.id,
    input: { ...extra, ...(formId !== undefined && { formId }) },
  });
