import { describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import { ArchiveField } from "~/fields";
import {
  ARCHIVE_FORM_MUTATION,
  definitionInput,
  en,
  type Form,
  LINK_FORM_MUTATION,
  withForms,
} from "~/forms";
import { codeOf } from "~/http";
import { Archive } from "~/projects";
import { registerFormUsage } from "../public";

const kit = authApp();

const UNLINK = `mutation($projectId: ID!, $formId: ID!) {
  unlinkForm(projectId: $projectId, formId: $formId)
}`;
const SET_TAB = `mutation($projectId: ID!, $formId: ID!, $tab: FormTabInput) {
  setFormTab(projectId: $projectId, formId: $formId, tab: $tab) {
    tab { name order }
  }
}`;
const LINK = `{ formId tab { name order }
  mappings { questionId customFieldId broken options { optionId } } }`;
const SET_MAPPINGS = `mutation($projectId: ID!, $formId: ID!, $mappings: [FormMappingInput!]!) {
  setFormMappings(projectId: $projectId, formId: $formId, mappings: $mappings) ${LINK}
}`;
const LINKS = `query($key: String!) { project(key: $key) { formLinks ${LINK} } }`;
const CREATE_FIELD = `mutation($input: CreateCustomFieldInput!) {
  createCustomField(input: $input) { id }
}`;

const steps = {
  id: "steps",
  source: "custom",
  kind: "text",
  labels: en("Steps"),
};

async function setup() {
  const context = await withForms(kit);
  const { asOwner, project, create, save, link } = context;
  const form = (await save(await create("One"), definitionInput(steps))).data
    ?.saveFormDraft as Form;
  const at = { projectId: project.id, formId: form.id };
  const field = async (name: string, kind: string) =>
    (
      await asOwner.call<{ createCustomField: { id: string } }>(CREATE_FIELD, {
        input: { projectId: project.id, name, kind },
      })
    ).createCustomField.id;
  const links = async () =>
    (
      await asOwner.call<{ project: { formLinks: Record<string, unknown>[] } }>(
        LINKS,
        { key: project.key },
      )
    ).project.formLinks;
  const map = (mappings: object[]) =>
    asOwner.attempt(SET_MAPPINGS, { ...at, mappings });
  await link(form.id);
  return { ...context, form, at, field, links, map };
}

describe("a form's links", () => {
  test("linking again revives the tab and the mappings", async () => {
    const { asOwner, at, field, links, map, link, form } = await setup();
    const customFieldId = await field("Steps", "text");
    await asOwner.call(SET_TAB, { ...at, tab: { name: " Bugs ", order: 2 } });
    await map([{ questionId: "steps", customFieldId }]);
    await asOwner.call(UNLINK, at);
    expect(await links()).toEqual([]);
    expect(codeOf(await asOwner.attempt(UNLINK, at))).toBe(
      "forms.errors.not-linked",
    );
    await link(form.id);
    expect(await links()).toEqual([
      {
        formId: form.id,
        tab: { name: "Bugs", order: 2 },
        mappings: [
          { questionId: "steps", customFieldId, broken: false, options: [] },
        ],
      },
    ]);
  });

  test("refuses a wrong mapping and marks a broken one", async () => {
    const { asOwner, project, field, links, map } = await setup();
    const count = await field("Count", "number");
    const refused = await map([{ questionId: "steps", customFieldId: count }]);
    expect(codeOf(refused)).toBe("validation.errors.invalid-input");
    const customFieldId = await field("Steps", "text");
    await map([{ questionId: "steps", customFieldId }]);
    await asOwner.call(ArchiveField, {
      id: customFieldId,
      projectId: project.id,
    });
    expect(await links()).toMatchObject([{ mappings: [{ broken: true }] }]);
  });

  test("10 forms a project at most, none archived", async () => {
    const { create, link, asOwner, project } = await setup();
    for (let i = 0; i < 9; i++) await link((await create(`f${i}`)).id);
    const extra = await create("Extra");
    expect(codeOf(await link(extra.id))).toBe("forms.errors.too-many-links");
    await asOwner.call(ARCHIVE_FORM_MUTATION, { id: extra.id });
    expect(
      codeOf(
        await asOwner.attempt(LINK_FORM_MUTATION, {
          projectId: project.id,
          formId: extra.id,
        }),
      ),
    ).toBe("forms.errors.archived");
  }, 30_000);

  test("is not removed while a key shows the form, nor in an archived project", async () => {
    const { asOwner, at, project } = await setup();
    const unregister = registerFormUsage(
      async (_, formId, projectId) =>
        formId === at.formId && projectId === at.projectId,
    );
    try {
      expect(codeOf(await asOwner.attempt(UNLINK, at))).toBe(
        "forms.errors.in-use",
      );
    } finally {
      unregister();
    }
    await asOwner.call(Archive, { id: project.id });
    expect(codeOf(await asOwner.attempt(UNLINK, at))).toBe(
      "forms.errors.project-archived",
    );
  });
});
