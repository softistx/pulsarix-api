import { describe, expect, test } from "bun:test";
import { CreateRule } from "~/automations";
import { required } from "~/conditions";
import {
  CREATE_FORM_MUTATION,
  definitionInput,
  en,
  LINK_FORM_MUTATION,
  SAVE_FORM_DRAFT_MUTATION,
} from "~/forms";
import { globalFixture } from "~/global-fields";
import { codeOf } from "~/http";
import { Move } from "~/issues";

const SetFlow = `mutation($projectId: ID!, $input: WorkflowInput!) {
  setWorkflow(projectId: $projectId, input: $input) { __typename }
}`;

// Every reader of a project's fields, on a global field it uses and on one it
// does not.
async function setup() {
  const t = await globalFixture();
  const shared = await t.used("Shared");
  const unused = await t.create("Unused");
  return { ...t, shared, unused };
}

describe("a global field in a project's readers", () => {
  test("issue values", async () => {
    const t = await setup();
    const issue = await t.make("One");
    const set = await t.set(issue.id, [
      { fieldId: t.shared.id, value: { text: "v" } },
    ]);
    expect(set).toMatchObject([{ fieldId: t.shared.id, text: "v" }]);
    const refused = await t.attempt(issue.id, [
      { fieldId: t.unused.id, value: { text: "v" } },
    ]);
    expect(codeOf(refused)).toBeDefined();
  });

  test("filters and sorting", async () => {
    const t = await setup();
    const one = await t.make("One");
    await t.make("Two");
    await t.set(one.id, [{ fieldId: t.shared.id, value: { text: "v" } }]);
    const eq = (fieldId: string) => ({
      fields: [{ fieldId, op: "eq", value: { text: "v" } }],
    });
    const by = (fieldId: string) => ({ field: "customField", fieldId });
    expect(await t.titles(eq(t.shared.id), by(t.shared.id))).toEqual(["One"]);
    await expect(t.titles(eq(t.unused.id))).rejects.toThrow();
    await expect(t.titles(undefined, by(t.unused.id))).rejects.toThrow();
  });

  test("workflow conditions", async () => {
    const t = await setup();
    const guard = (id: string) =>
      t.asOwner.attempt(SetFlow, {
        projectId: t.projectId,
        input: {
          transitions: [{ to: t.done, conditions: [required(`fields.${id}`)] }],
        },
      });
    expect(codeOf(await guard(t.unused.id))).toBe("workflow.errors.invalid");
    expect(codeOf(await guard(t.shared.id))).toBeUndefined();
    const issue = await t.make("One");
    const move = () =>
      t.asOwner.attempt(Move, {
        id: issue.id,
        statusId: t.done,
        projectId: t.projectId,
      });
    expect(codeOf(await move())).toBe("workflow.errors.condition-failed");
    await t.set(issue.id, [{ fieldId: t.shared.id, value: { text: "v" } }]);
    expect(codeOf(await move())).toBeUndefined();
  });

  test("automation rules", async () => {
    const t = await setup();
    const rule = (fieldId: string) =>
      t.asOwner.attempt(CreateRule, {
        input: {
          projectId: t.projectId,
          name: "r",
          trigger: { fieldChanged: { field: `fields.${fieldId}` } },
          actions: [
            { setField: { custom: { fieldId, value: { text: "v" } } } },
          ],
        },
      });
    expect(codeOf(await rule(t.shared.id))).toBeUndefined();
    expect(codeOf(await rule(t.unused.id))).toBeDefined();
  });

  test("form mappings", async () => {
    const t = await setup();
    const call = t.asOwner.call;
    const { createForm } = await call<{
      createForm: { id: string; version: number };
    }>(CREATE_FORM_MUTATION, {
      input: { name: "F", preset: "minimal", mainLanguage: "en" },
    });
    await call(SAVE_FORM_DRAFT_MUTATION, {
      id: createForm.id,
      input: {
        version: createForm.version,
        definition: definitionInput({
          id: "steps",
          source: "custom",
          kind: "text",
          labels: en("Steps"),
        }),
      },
    });
    const at = { projectId: t.projectId, formId: createForm.id };
    await call(LINK_FORM_MUTATION, at);
    const link = "{ mappings { customFieldId broken } }";
    const map = (customFieldId: string) =>
      t.asOwner.attempt(
        `mutation($projectId: ID!, $formId: ID!, $mappings: [FormMappingInput!]!) {
          setFormMappings(projectId: $projectId, formId: $formId, mappings: $mappings) ${link}
        }`,
        { ...at, mappings: [{ questionId: "steps", customFieldId }] },
      );
    const links = async () =>
      (
        await call<{ project: { formLinks: unknown[] } }>(
          `query($key: String!) { project(key: $key) { formLinks ${link} } }`,
          { key: t.project.key },
        )
      ).project.formLinks;
    expect(codeOf(await map(t.unused.id))).toBe(
      "validation.errors.invalid-input",
    );
    expect(codeOf(await map(t.shared.id))).toBeUndefined();
    expect(await links()).toMatchObject([{ mappings: [{ broken: false }] }]);
    await t.stop(t.shared.id);
    expect(await links()).toMatchObject([{ mappings: [{ broken: true }] }]);
  });
});
