import { describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import { definitionInput, en, type Form, fieldsOf, withForms } from "~/forms";
import { codeOf, type GraphQLFailure } from "~/http";

const kit = authApp();

const CREATE_FIELD_MUTATION = `mutation($input: CreateCustomFieldInput!) {
  createCustomField(input: $input) { id }
}`;
const FIELDS_QUERY = `query($key: String!) {
  project(key: $key) { fields(includeArchived: true) { id name kind types } }
}`;

interface Field {
  id: string;
  name: string;
  kind: string;
  types: string[];
}

const custom = (id: string, label: string, newField: object) => ({
  id,
  source: "custom",
  labels: en(label),
  newField,
});
const issuesOf = (result: { errors?: readonly GraphQLFailure[] }) =>
  result.errors?.[0]?.extensions?.fields?.map((f) => f.path);

async function setup() {
  const context = await withForms(kit);
  const { asOwner, project } = context;
  const fields = async () =>
    (
      await asOwner.call<{ project: { fields: Field[] } }>(FIELDS_QUERY, {
        key: project.key,
      })
    ).project.fields;
  const addField = async (name: string, kind: string) =>
    (
      await asOwner.call<{ createCustomField: { id: string } }>(
        CREATE_FIELD_MUTATION,
        { input: { projectId: project.id, name, kind } },
      )
    ).createCustomField.id;
  const drafted = async (...extra: object[]) => {
    const form = await context.create("One");
    const saved = await context.save(form, definitionInput(...extra));
    return saved.data?.saveFormDraft as Form;
  };
  return { ...context, fields, addField, drafted };
}

describe("publishing a form", () => {
  test("creates the missing fields, reuses one, and freezes them", async () => {
    const { drafted, addField, fields, publish } = await setup();
    const steps = await addField("Steps", "text");
    const form = await drafted(custom("steps", "steps", { kind: "text" }), {
      ...custom("env", "Environment", {
        kind: "singleChoice",
        options: [{ id: "latest", label: "Latest" }],
      }),
      optionLabels: [{ id: "latest", labels: en("Newest") }],
    });
    const published = (await publish(form)).data?.publishForm as Form;
    const project = await fields();
    expect(project.map((f) => [f.name, f.types])).toEqual([
      ["Steps", []],
      ["Environment", []],
    ]);
    const [, first, second] = fieldsOf(published.draft);
    expect(first).toMatchObject({ customFieldId: steps, newField: null });
    expect(second?.customFieldId).toBe(project[1]?.id ?? "");
    const version = published.published;
    expect(version?.number).toBe(1);
    const frozen = fieldsOf(version?.definition ?? published.draft)[2];
    expect(frozen?.customField).toMatchObject({ name: "Environment" });
    expect(frozen?.optionLabels[0]?.id).toBe(
      frozen?.customField?.options[0]?.id ?? "",
    );
    expect(published.unpublishedChanges).toBe(false);
    const again = (await publish(published)).data?.publishForm;
    expect(again?.published?.number).toBe(2);
    expect(await fields()).toHaveLength(2);
  });

  test("returns every problem and creates nothing", async () => {
    const { drafted, addField, fields, publish, read } = await setup();
    await addField("Count", "number");
    const form = await drafted(
      custom("new", "Browser", { kind: "text" }),
      custom("count", "count", { kind: "text" }),
      { id: "email", source: "email" },
    );
    const refused = await publish(form);
    expect(codeOf(refused)).toBe("validation.errors.invalid-input");
    expect(issuesOf(refused)).toEqual([
      "fields.email.labels",
      "fields.count.newField.name",
    ]);
    expect(await fields()).toHaveLength(1);
    expect((await read(form.id)).published).toBeNull();
  });

  test("a version read too early is refused", async () => {
    const { drafted, publish } = await setup();
    const form = await drafted();
    expect(codeOf(await publish(form, form.version - 1))).toBe(
      "forms.errors.stale-version",
    );
  });
});
