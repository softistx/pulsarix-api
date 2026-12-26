import { describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import { definitionInput, en, type Form, fieldsOf, withForms } from "~/forms";
import { codeOf, type GraphQLFailure } from "~/http";

const kit = authApp();

const FIELDS_QUERY = `query($key: String!) {
  project(key: $key) { fields(includeArchived: true) { id } }
}`;
const LINKS_QUERY = `query($id: ID!) {
  form(id: $id) { links { project { id key } } }
}`;

const custom = (id: string, label: string, extra: object) => ({
  id,
  source: "custom",
  labels: en(label),
  ...extra,
});
const issuesOf = (result: { errors?: readonly GraphQLFailure[] }) =>
  result.errors?.[0]?.extensions?.fields?.map((f) => f.path);

async function setup() {
  const context = await withForms(kit);
  const drafted = async (...extra: object[]) => {
    const form = await context.create("One");
    const saved = await context.save(form, definitionInput(...extra));
    return saved.data?.saveFormDraft as Form;
  };
  return { ...context, drafted };
}

describe("publishing a form", () => {
  test("freezes the questions and creates no project field", async () => {
    const { drafted, publish, asOwner, project, link } = await setup();
    const form = await drafted(
      custom("steps", "steps", { kind: "text" }),
      custom("env", "Environment", {
        kind: "singleChoice",
        options: [{ id: "latest", label: "Latest" }],
        optionLabels: [{ id: "latest", labels: en("Newest") }],
      }),
    );
    await link(form.id);
    const published = (await publish(form)).data?.publishForm as Form;
    expect(published.published?.number).toBe(1);
    const frozen = fieldsOf(published.published?.definition ?? form.draft)[2];
    expect(frozen).toMatchObject({
      kind: "singleChoice",
      options: [{ id: "latest", label: "Latest" }],
    });
    expect(published.unpublishedChanges).toBe(false);
    const again = (await publish(published)).data?.publishForm;
    expect(again?.published?.number).toBe(2);
    const fields = await asOwner.call<{ project: { fields: unknown[] } }>(
      FIELDS_QUERY,
      { key: project.key },
    );
    expect(fields.project.fields).toEqual([]);
    // The projects a publication reaches can be named before confirming it.
    expect(
      await asOwner.call<object>(LINKS_QUERY, { id: form.id }),
    ).toMatchObject({
      form: { links: [{ project: { id: project.id, key: project.key } }] },
    });
  });

  test("returns every problem and publishes nothing", async () => {
    const { drafted, publish, read } = await setup();
    const form = await drafted(
      custom("new", "Browser", {}),
      custom("env", "Environment", { kind: "singleChoice" }),
      { id: "email", source: "email" },
    );
    const refused = await publish(form);
    expect(codeOf(refused)).toBe("validation.errors.invalid-input");
    expect(issuesOf(refused)).toEqual([
      "fields.email.labels",
      "fields.new.kind",
      "fields.env.options",
    ]);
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
