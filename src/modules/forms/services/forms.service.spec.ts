import { describe, expect, test } from "bun:test";
import { authApp, memberWith } from "~/auth";
import {
  ARCHIVE_FORM_MUTATION,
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
import { registerFormRequests, registerFormUsage } from "../public";

const kit = authApp();

const FORMS_QUERY = `query($includeArchived: Boolean) {
  forms(includeArchived: $includeArchived) { name processing }
}`;
const PROJECT_FORMS_QUERY = `query($key: String!) {
  project(key: $key) { forms { name } formLinks { formId unlinkedAt } }
}`;
const RESTORE_FORM_MUTATION = `mutation($id: ID!) {
  restoreForm(id: $id) { archivedAt }
}`;
const PROCESSING_MUTATION = `mutation($id: ID!) {
  setFormProcessing(id: $id, processing: request) { processing }
}`;
const PRESETS_QUERY = `query { formPresets { id names { language label } } }`;

describe("forms", () => {
  test("creates from each preset and lists by name", async () => {
    const { create, asOwner } = await withForms(kit);
    const report = await create("Report", "report");
    expect(report).toMatchObject({
      mainLanguage: "en",
      unpublishedChanges: true,
      published: null,
    });
    expect(fieldsOf(report.draft).map((f) => f.id)).toContain("impact");
    for (const preset of ["idea", "question", "bug", "minimal"]) {
      await create(preset, preset);
    }
    const listed = await asOwner.call<{ forms: { name: string }[] }>(
      FORMS_QUERY,
    );
    expect(listed.forms.map((f) => f.name)).toEqual([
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

  test("names are unique in the organisation, 50 forms at most", async () => {
    const { create, asOwner } = await withForms(kit);
    const first = await create("Équipe");
    const refused = async (name: string) =>
      codeOf(
        await asOwner.attempt(CREATE_FORM_MUTATION, {
          input: { name, preset: "minimal" },
        }),
      );
    expect(await refused(" equipe ")).toBe("forms.errors.name-taken");
    for (let i = 1; i < 50; i++) await create(`f${i}`);
    expect(await refused("one more")).toBe("forms.errors.too-many");
    const copy = await asOwner.attempt(DUPLICATE_FORM_MUTATION, {
      id: first.id,
      name: "Copy",
    });
    expect(codeOf(copy)).toBe("forms.errors.too-many");
    // An archived form does not count.
    await asOwner.call(ARCHIVE_FORM_MUTATION, { id: first.id });
    expect(await refused("one more")).toBeUndefined();
    expect(
      codeOf(await asOwner.attempt(RESTORE_FORM_MUTATION, { id: first.id })),
    ).toBe("forms.errors.too-many");
  }, 60_000);

  test("saves a draft under its version, renames and duplicates", async () => {
    const { create, save, read, asOwner } = await withForms(kit);
    const form = await create("One");
    const saved = await save(form, definitionInput());
    expect(saved.data?.saveFormDraft.draft.title).toEqual(en("Contact us"));
    expect(codeOf(await save(form, definitionInput()))).toBe(
      "forms.errors.stale-version",
    );
    const at = { id: form.id };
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
    const { create, save, publish, asOwner } = await withForms(kit);
    const form = await create("One");
    const discard = () =>
      asOwner.attempt<{ discardFormDraft: Form }>(DISCARD_FORM_DRAFT_MUTATION, {
        id: form.id,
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

  test("a form in use is neither deleted nor archived", async () => {
    const { create, asOwner } = await withForms(kit);
    const at = { id: (await create("One")).id };
    const remove = () => asOwner.attempt(DELETE_FORM_MUTATION, at);
    const unregister = registerFormUsage(async (_, id) => id === at.id);
    try {
      expect(codeOf(await remove())).toBe("forms.errors.in-use");
      expect(codeOf(await asOwner.attempt(ARCHIVE_FORM_MUTATION, at))).toBe(
        "forms.errors.in-use",
      );
    } finally {
      unregister();
    }
    expect((await remove()).errors).toBeUndefined();
    expect(codeOf(await remove())).toBe("forms.errors.not-found");
  });

  test("a form with requests is archived, never deleted", async () => {
    const { create, save, link, asOwner, project } = await withForms(kit);
    const form = await create("One");
    await link(form.id);
    const at = { id: form.id };
    const unregister = registerFormRequests(async (_, id) => id === form.id);
    try {
      expect(codeOf(await asOwner.attempt(DELETE_FORM_MUTATION, at))).toBe(
        "forms.errors.has-requests",
      );
    } finally {
      unregister();
    }
    const { archiveForm } = await asOwner.call<{ archiveForm: typeof form }>(
      ARCHIVE_FORM_MUTATION,
      at,
    );
    expect(codeOf(await save(archiveForm, definitionInput()))).toBe(
      "forms.errors.archived",
    );
    const listed = async (includeArchived: boolean) =>
      (
        await asOwner.call<{ forms: unknown[] }>(FORMS_QUERY, {
          includeArchived,
        })
      ).forms.length;
    expect([await listed(false), await listed(true)]).toEqual([0, 1]);
    const offered = async () =>
      (
        await asOwner.call<{ project: { forms: unknown[] } }>(
          PROJECT_FORMS_QUERY,
          { key: project.key },
        )
      ).project.forms.length;
    expect(await offered()).toBe(0);
    await asOwner.call(RESTORE_FORM_MUTATION, at);
    expect(await offered()).toBe(1);
  });

  test("sets how its requests are handled", async () => {
    const { create, asOwner } = await withForms(kit);
    const form = await create("One");
    expect(form.processing).toBe("ticket");
    expect(
      await asOwner.call<object>(PROCESSING_MUTATION, { id: form.id }),
    ).toEqual({ setFormProcessing: { processing: "request" } });
  });

  test("members read, only the organisation's managers write", async () => {
    const context = await withForms(kit);
    const { create, organisation, owner } = context;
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
    expect((await asViewer.attempt(FORMS_QUERY)).errors).toBeUndefined();
    expect(
      codeOf(await asViewer.attempt(DELETE_FORM_MUTATION, { id: form.id })),
    ).toBe("auth.errors.forbidden");
  });
});
