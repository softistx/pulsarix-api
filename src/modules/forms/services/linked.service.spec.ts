import { describe, expect, test } from "bun:test";
import { memberWith } from "~/auth";
import { kit } from "~/fields";
import {
  type Definition,
  DISCARD_FORM_DRAFT_MUTATION,
  DUPLICATE_FORM_MUTATION,
  definitionInput,
  en,
  fieldsOf,
} from "~/forms";
import { ArchiveGlobal, globalFixture, UpdateGlobal } from "~/global-fields";
import { codeOf } from "~/http";

const shape = `{ groups { fields {
  id code kind customFieldId required labels { language label }
  helps { language label } options { id code label colour }
} } }`;
const Form = `id version unpublishedChanges draft ${shape}
  published { definition ${shape} }`;
const Create = `mutation($input: CreateFormInput!) {
  createForm(input: $input) { ${Form} }
}`;
const Read = `query($id: ID!) { form(id: $id) { ${Form} } }`;
const Save = `mutation($id: ID!, $input: SaveFormDraftInput!) {
  saveFormDraft(id: $id, input: $input) { ${Form} }
}`;
const Publish = `mutation($id: ID!) { publishForm(id: $id) { ${Form} } }`;
const AsGlobal = `mutation($id: ID!, $version: Int!, $questionId: ID!, $name: String!) {
  saveFormQuestionAsGlobalField(id: $id, version: $version, questionId: $questionId, name: $name) { ${Form} }
}`;
const Using = `query { globalCustomFields(includeArchived: true) {
  id name forms { id }
} }`;

type Text = { language: string; label: string };
interface Question {
  id: string;
  code: string;
  kind: string;
  customFieldId: string | null;
  labels: Text[];
  helps: Text[];
  options: { id: string; code: string; label: string; colour: string }[];
}
type Shape = { groups: { fields: Question[] }[] };
interface Stored {
  id: string;
  version: number;
  unpublishedChanges: boolean;
  draft: Shape;
  published: { definition: Shape } | null;
}

const question = (shape: Shape | undefined, id = "team") =>
  shape?.groups.flatMap((group) => group.fields).find((one) => one.id === id);

async function world() {
  const t = await globalFixture();
  const field = await t.create("Team", "singleChoice", {
    options: [
      { label: "Red", colour: "#ff0000" },
      { label: "Blue", colour: "#0000ff" },
    ],
  });
  const [red, blue] = field.options.map((option) => option.id) as [
    string,
    string,
  ];
  const create = async (name: string) =>
    (
      await t.asOwner.call<{ createForm: Stored }>(Create, {
        input: { name, preset: "minimal", mainLanguage: "en" },
      })
    ).createForm;
  const save = (form: Pick<Stored, "id" | "version">, ...fields: object[]) =>
    t.asOwner.attempt<{ saveFormDraft: Stored }>(Save, {
      id: form.id,
      input: { version: form.version, definition: definitionInput(...fields) },
    });
  const saved = async (
    form: Pick<Stored, "id" | "version">,
    ...fields: object[]
  ) => {
    const { data, errors } = await save(form, ...fields);
    if (!data) throw new Error(JSON.stringify(errors));
    return data.saveFormDraft;
  };
  const publish = (id: string) =>
    t.asOwner.attempt<{ publishForm: Stored }>(Publish, { id });
  const read = async (id: string) =>
    (await t.asOwner.call<{ form: Stored }>(Read, { id })).form;
  const linked = (more: object = {}) => ({
    id: "team",
    source: "custom",
    kind: "text",
    customFieldId: field.id,
    labels: en("Sent by the client"),
    ...more,
  });
  const change = (input: object, id = field.id) =>
    t.asOwner.call(UpdateGlobal, { id, input });
  const using = async () =>
    (
      await t.asOwner.call<{
        globalCustomFields: {
          id: string;
          name: string;
          forms: { id: string }[];
        }[];
      }>(Using)
    ).globalCustomFields;
  const asGlobal = (form: Stored, name: string, questionId = "team") =>
    t.asOwner.attempt<{ saveFormQuestionAsGlobalField: Stored }>(AsGlobal, {
      id: form.id,
      version: form.version,
      questionId,
      name,
    });
  return {
    ...t,
    field,
    red,
    blue,
    createForm: create,
    save,
    saved,
    publish,
    read,
    linked,
    change,
    using,
    asGlobal,
  };
}

const issuesOf = (attempt: {
  errors?: { extensions?: { fields?: { path: string; code: string }[] } }[];
}) => attempt.errors?.[0]?.extensions?.fields;

describe("a question linked to a global field", () => {
  test("copies the field, whatever the client sends, and keeps its own flags", async () => {
    const t = await world();
    const form = await t.saved(
      await t.createForm("A"),
      t.linked({ required: true, helps: en("Mine") }),
    );
    expect(question(form.draft)).toMatchObject({
      customFieldId: t.field.id,
      kind: "singleChoice",
      required: true,
      labels: en("Team"),
      helps: [],
      options: [
        { id: t.red, label: "Red" },
        { id: t.blue, label: "Blue" },
      ],
    });
  });

  test("follows the field in every draft, not in what is published", async () => {
    const t = await world();
    const first = await t.saved(await t.createForm("A"), t.linked());
    const second = await t.saved(await t.createForm("B"), t.linked());
    await t.publish(first.id);
    const before = await t.read(first.id);
    await t.change({
      name: "Squad",
      options: [{ id: t.red, label: "Crimson", colour: "#aa0000" }],
    });
    const after = await t.read(first.id);
    expect(after.version).toBe(before.version);
    expect(after.unpublishedChanges).toBe(true);
    for (const form of [after, await t.read(second.id)]) {
      expect(question(form.draft)).toMatchObject({
        labels: en("Squad"),
        options: [{ id: t.red, label: "Crimson" }],
      });
    }
    expect(question(after.draft)?.options[0]?.code).toBe(
      question(before.draft)?.options[0]?.code as string,
    );
    expect(question(after.published?.definition)).toMatchObject({
      labels: en("Team"),
      options: [{ label: "Red" }, { label: "Blue" }],
    });
    // The author who had the form open saves with the version read before.
    const again = await t.saved(before, t.linked({ required: true }));
    expect(question(again.draft)).toMatchObject({ labels: en("Squad") });
  });

  test("reports a condition naming an option the field dropped", async () => {
    const t = await world();
    const form = await t.saved(await t.createForm("A"), t.linked());
    const blue = question(form.draft)?.options[1]?.code as string;
    const dependent = {
      id: "why",
      source: "custom",
      kind: "text",
      labels: en("Why"),
      condition: {
        match: "all",
        rules: [
          {
            question: question(form.draft)?.code,
            operator: "in",
            values: [blue],
          },
        ],
      },
    };
    await t.saved(form, t.linked(), dependent);
    await t.change({
      options: [{ id: t.red, label: "Red", colour: "#ff0000" }],
    });
    const refused = await t.publish(form.id);
    expect(issuesOf(refused)?.map((one) => one.code)).toEqual([
      "forms.errors.condition-broken",
    ]);
  });

  test("refuses a person, an archived or an unknown field, and a second link", async () => {
    const t = await world();
    const form = await t.createForm("A");
    const person = await t.create("Who", "person");
    const refusal = async (...fields: object[]) =>
      issuesOf(await t.save(form, ...fields))?.map((one) => one.code);
    expect(await refusal(t.linked({ customFieldId: person.id }))).toEqual([
      "forms.errors.linked-person",
    ]);
    expect(
      await refusal(t.linked({ customFieldId: "0123456789abcdef01234567" })),
    ).toEqual(["forms.errors.linked-not-found"]);
    expect(await refusal(t.linked(), t.linked({ id: "again" }))).toContain(
      "forms.errors.duplicate",
    );
    await t.asOwner.call(ArchiveGlobal, { id: t.field.id });
    expect(await refusal(t.linked())).toEqual(["forms.errors.linked-archived"]);
  });

  test("keeps, and publishes, the link to a field archived since", async () => {
    const t = await world();
    const form = await t.saved(await t.createForm("A"), t.linked());
    await t.asOwner.call(ArchiveGlobal, { id: t.field.id });
    const kept = await t.saved(form, t.linked({ required: true }));
    expect(question(kept.draft)?.customFieldId).toBe(t.field.id);
    expect(codeOf(await t.publish(form.id))).toBeUndefined();
  });

  test("stays linked when the link is left out, and detaches on null", async () => {
    const t = await world();
    const form = await t.saved(await t.createForm("A"), t.linked());
    const { customFieldId: _, ...left } = t.linked();
    const same = await t.saved(form, left);
    expect(question(same.draft)?.customFieldId).toBe(t.field.id);
    const options = question(same.draft)?.options ?? [];
    const detached = await t.saved(
      same,
      t.linked({
        customFieldId: null,
        kind: "singleChoice",
        labels: en("Mine now"),
        options: options.map(({ code: _, ...option }) => option),
      }),
    );
    expect(question(detached.draft)).toMatchObject({
      customFieldId: null,
      labels: en("Mine now"),
    });
    await t.change({ name: "Squad" });
    const after = await t.read(form.id);
    expect(question(after.draft)?.labels).toEqual(en("Mine now"));
  });

  test("keeps the link in a duplicate, and refreshes it on a discard", async () => {
    const t = await world();
    const form = await t.saved(await t.createForm("A"), t.linked());
    const { duplicateForm } = await t.asOwner.call<{
      duplicateForm: { id: string; draft: Definition };
    }>(DUPLICATE_FORM_MUTATION, { id: form.id, name: "Copy" });
    expect(fieldsOf(duplicateForm.draft).map((one) => one.id)).toContain(
      "team",
    );
    const copy = await t.read(duplicateForm.id);
    expect(question(copy.draft)?.customFieldId).toBe(t.field.id);
    await t.publish(form.id);
    await t.change({ name: "Squad" });
    await t.asOwner.call(DISCARD_FORM_DRAFT_MUTATION, { id: form.id });
    const restored = await t.read(form.id);
    expect(question(restored.draft)).toMatchObject({
      customFieldId: t.field.id,
      labels: en("Squad"),
    });
  });

  test("is listed by its field, for drafts and published versions", async () => {
    const t = await world();
    const form = await t.saved(await t.createForm("A"), t.linked());
    const unused = await t.create("Unused");
    const formsOf = async (id: string) =>
      (await t.using()).find((one) => one.id === id)?.forms;
    expect(await formsOf(t.field.id)).toEqual([{ id: form.id }]);
    expect(await formsOf(unused.id)).toEqual([]);
    await t.publish(form.id);
    const published = await t.read(form.id);
    await t.saved(published, t.linked({ customFieldId: null }));
    expect(await formsOf(t.field.id)).toEqual([{ id: form.id }]);
  });

  test("is not a member's to save as a field, nor another organisation's", async () => {
    const t = await world();
    const form = await t.saved(await t.createForm("A"), t.linked());
    const other = await world();
    expect(codeOf(await other.asOwner.attempt(Read, { id: form.id }))).toBe(
      "forms.errors.not-found",
    );
    const own = await other.createForm("B");
    expect(
      issuesOf(await other.save(own, t.linked()))?.map((one) => one.code),
    ).toEqual(["forms.errors.linked-not-found"]);
    await other.change({ name: "Elsewhere" });
    expect(question((await t.read(form.id)).draft)?.labels).toEqual(en("Team"));
    const member = await memberWith(
      kit,
      t.organisation.id,
      t.owner.token,
      "member",
    );
    const asMember = kit.client(member.token, {
      organisation: t.organisation.id,
    });
    const tried = await asMember.attempt(AsGlobal, {
      id: form.id,
      version: form.version,
      questionId: "team",
      name: "Mine",
    });
    expect(codeOf(tried)).toBe("auth.errors.forbidden");
  });
});

describe("saving a question as a global field", () => {
  const own = {
    id: "team",
    source: "custom",
    kind: "singleChoice",
    labels: en("Your team"),
    options: [{ id: "red", label: "Red", colour: "#ff0000" }],
  };

  test("creates the field and links the question in one go", async () => {
    const t = await world();
    const form = await t.saved(await t.createForm("A"), own);
    const code = question(form.draft)?.options[0]?.code;
    const { data } = await t.asGlobal(form, "Squad");
    const linked = question(data?.saveFormQuestionAsGlobalField.draft);
    const made = (await t.using()).find((one) => one.name === "Squad");
    expect(made?.forms).toEqual([{ id: form.id }]);
    expect(linked).toMatchObject({
      customFieldId: made?.id,
      labels: en("Your team"),
      options: [{ code, label: "Red" }],
    });
    expect(linked?.options[0]?.id).not.toBe("red");
  });

  test("refuses a taken name, and leaves the question as it was", async () => {
    const t = await world();
    const form = await t.saved(await t.createForm("A"), own);
    const refused = await t.asGlobal(form, "team");
    expect(codeOf(refused)).toBe("fields.errors.name-taken");
    expect(question((await t.read(form.id)).draft)?.customFieldId).toBeNull();
    expect(issuesOf(await t.asGlobal(form, " "))?.[0]?.path).toBe("name");
    expect(issuesOf(await t.asGlobal(form, "New", "title"))?.[0]?.path).toBe(
      "fields.title",
    );
  });
});
