import { describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import {
  definitionInput,
  type Form,
  TAKE_PROPOSAL_MUTATION,
  withForms,
} from "~/forms";
import { codeOf } from "~/http";
import { Archive } from "~/projects";
import { tenancy } from "../../../config/db";
import { sourceHash } from "../rules";
import { TranslationStoreService } from "./translation-store.service";

const kit = authApp();

async function setup() {
  const context = await withForms(kit);
  const { organisation, project, create, save } = context;
  const store = new TranslationStoreService(
    await tenancy.databaseOf(organisation.id),
  );
  const created = await create("One");
  const saved = await save(created, definitionInput());
  const form = saved.data?.saveFormDraft as Form;
  const at = { formId: form.id, projectId: project.id };
  const row = (source: string) => ({
    path: "title",
    language: "fr",
    sourceHash: sourceHash(source),
  });
  return { ...context, form, at, row, store };
}

describe("storing translations", () => {
  test("drops an answer for a source a save has changed, keeps a failure", async () => {
    const { store, at, row, read, form } = await setup();
    const late = { ...row("Old title"), text: "Tard" };
    const failed = { ...row("Contact us"), reason: "too-long" };
    expect(
      await store.store({ ...at, results: [late], failures: [failed] }),
    ).toEqual({ stored: 0, proposed: 0, confirmed: 0, failed: 1, dropped: 1 });
    const after = await read(form.id);
    expect(after.version).toBe(form.version);
    expect(after.translations.find((t) => t.path === "title")).toMatchObject({
      state: "missing",
      failure: "too-long",
    });
  });

  test("a proposal can be taken once the person's text is removed", async () => {
    const { store, at, row, read, form, save, asOwner } = await setup();
    const french = { language: "fr", label: "Écrivez-nous" };
    const input = definitionInput();
    const mine = { ...input, title: [...input.title, french] };
    const written = (await save(form, mine)).data?.saveFormDraft as Form;
    await store.store({
      ...at,
      results: [{ ...row("Contact us"), text: "Nouveau" }],
    });
    await save(written, input);
    await asOwner.call(TAKE_PROPOSAL_MUTATION, {
      id: form.id,
      projectId: at.projectId,
      language: "fr",
      path: "title",
    });
    const after = await read(form.id);
    expect(after.translations.find((r) => r.path === "title")).toMatchObject({
      state: "current",
      text: "Nouveau",
    });
  });

  test("two batches both land, and an archived project takes none", async () => {
    const { store, at, row, read, form, asOwner } = await setup();
    const results = [{ ...row("Contact us"), text: "Contactez-nous" }];
    const title = {
      ...row("Title"),
      path: "groups[#main].fields[#title].labels",
      text: "Titre",
    };
    await Promise.all([
      store.store({ ...at, results }),
      store.store({ ...at, results: [title] }),
    ]);
    const texts = (await read(form.id)).translations.map((t) => t.text);
    expect(texts).toEqual(["Contactez-nous", "Titre"]);
    await asOwner.call(Archive, { id: at.projectId });
    const refused = await store.store({ ...at, results }).catch((e) => e);
    expect(codeOf({ errors: [refused] })).toBe("forms.errors.project-archived");
  });
});
