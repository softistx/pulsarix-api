import { describe, expect, test } from "bun:test";
import { authApp, memberWith } from "~/auth";
import {
  CREATE_FORM_MUTATION,
  DELETE_FORM_MUTATION,
  DISCARD_FORM_DRAFT_MUTATION,
  DUPLICATE_FORM_MUTATION,
  definitionInput,
  en,
  type Form,
  fieldsOf,
  RENAME_FORM_MUTATION,
  withForms,
} from "~/forms";
import { codeOf } from "~/http";
import { Archive } from "~/projects";
import { registerFormUsage } from "../public";

const kit = authApp();

const FORMS_QUERY = `query($key: String!) {
  project(key: $key) { forms { name } }
}`;
const PRESETS_QUERY = `query { formPresets { id names { language label } } }`;

describe("forms", () => {
  test("creates from each preset and lists by name", async () => {
    const { create, asOwner, project } = await withForms(kit);
    const report = await create("Report", "report");
    expect(report).toMatchObject({
      mainLanguage: "EN",
      unpublishedChanges: true,
      published: null,
    });
    expect(fieldsOf(report.draft).map((f) => f.id)).toContain("impact");
    for (const preset of ["idea", "question", "bug", "minimal"]) {
      await create(preset, preset);
    }
    const listed = await asOwner.call<{
      project: { forms: { name: string }[] };
    }>(FORMS_QUERY, { key: project.key });
    expect(listed.project.forms.map((f) => f.name)).toEqual([
      "bug",
      "idea",
      "minimal",
      "question",
      "Report",
    ]);
    const { formPresets } = await asOwner.call<{
      formPresets: { id: string }[];
    }>(PRESETS_QUERY);
    expect(formPresets.map((p) => p.id)).toEqual([
      "report",
      "idea",
      "question",
      "bug",
      "minimal",
    ]);
  });

  test("names are unique, 20 forms at most", async () => {
    const { create, asOwner, project } = await withForms(kit);
    const first = await create("Équipe");
    const refused = async (name: string) =>
      codeOf(
        await asOwner.attempt(CREATE_FORM_MUTATION, {
          input: { projectId: project.id, name, preset: "minimal" },
        }),
      );
    expect(await refused(" equipe ")).toBe("forms.errors.name-taken");
    for (let i = 1; i < 20; i++) await create(`f${i}`);
    expect(await refused("one more")).toBe("forms.errors.too-many");
    const copy = await asOwner.attempt(DUPLICATE_FORM_MUTATION, {
      id: first.id,
      projectId: project.id,
      name: "Copy",
    });
    expect(codeOf(copy)).toBe("forms.errors.too-many");
  }, 30_000);

  test("saves a draft under its version, renames and duplicates", async () => {
    const { create, save, read, asOwner, project } = await withForms(kit);
    const form = await create("One");
    const saved = await save(form, definitionInput());
    expect(saved.data?.saveFormDraft.draft.title).toEqual(en("Contact us"));
    expect(codeOf(await save(form, definitionInput()))).toBe(
      "forms.errors.stale-version",
    );
    const at = { id: form.id, projectId: project.id };
    const { renameForm } = await asOwner.call<{ renameForm: Form }>(
      RENAME_FORM_MUTATION,
      { ...at, name: "Two" },
    );
    expect(renameForm.name).toBe("Two");
    const { duplicateForm } = await asOwner.call<{ duplicateForm: Form }>(
      DUPLICATE_FORM_MUTATION,
      { ...at, name: "Three" },
    );
    expect(duplicateForm.draft).toEqual((await read(form.id)).draft);
    expect(duplicateForm.published).toBeNull();
  });

  test("discard needs a publication, and brings the draft back", async () => {
    const { create, save, publish, asOwner, project } = await withForms(kit);
    const form = await create("One");
    const discard = () =>
      asOwner.attempt<{ discardFormDraft: Form }>(DISCARD_FORM_DRAFT_MUTATION, {
        id: form.id,
        projectId: project.id,
      });
    expect(codeOf(await discard())).toBe("forms.errors.not-published");
    const published = (await publish(form)).data?.publishForm as Form;
    expect(published.unpublishedChanges).toBe(false);
    const changed = (await save(published, definitionInput())).data
      ?.saveFormDraft as Form;
    expect(changed.unpublishedChanges).toBe(true);
    const back = (await discard()).data?.discardFormDraft;
    expect(back?.unpublishedChanges).toBe(false);
    expect(back?.draft).toEqual(published.draft);
  });

  test("a form in use is not deleted", async () => {
    const { create, asOwner, project } = await withForms(kit);
    const form = await create("One");
    const remove = () =>
      asOwner.attempt(DELETE_FORM_MUTATION, {
        id: form.id,
        projectId: project.id,
      });
    const unregister = registerFormUsage(async (_, id) => id === form.id);
    try {
      expect(codeOf(await remove())).toBe("forms.errors.in-use");
    } finally {
      unregister();
    }
    expect((await remove()).errors).toBeUndefined();
    expect(codeOf(await remove())).toBe("forms.errors.not-found");
  });

  test("members read, only managers write, archived projects refuse", async () => {
    const context = await withForms(kit);
    const { create, asOwner, organisation, owner, project } = context;
    const form = await create("One");
    const viewer = await memberWith(
      kit,
      organisation.id,
      owner.token,
      "viewer",
    );
    const asViewer = kit.client(viewer.token, {
      organisation: organisation.id,
    });
    const at = { id: form.id, projectId: project.id };
    expect(
      (await asViewer.attempt(FORMS_QUERY, { key: project.key })).errors,
    ).toBeUndefined();
    expect(codeOf(await asViewer.attempt(DELETE_FORM_MUTATION, at))).toBe(
      "auth.errors.forbidden",
    );
    await asOwner.call(Archive, { id: project.id });
    expect(codeOf(await asOwner.attempt(DELETE_FORM_MUTATION, at))).toBe(
      "forms.errors.project-archived",
    );
  });
});
