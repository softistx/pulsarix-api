import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  CREATE_FORM_MUTATION,
  FORM_QUERY,
  type Form,
  PUBLISH_FORM_MUTATION,
  SAVE_FORM_DRAFT_MUTATION,
  type Text,
} from "~/forms";
import { codeOf } from "~/http";
import { goodReport, intakeKit } from "~/intake";
import { reportsOf } from "~/submit";
import { giveForm } from "~/widget-forms";
import { coreMongo } from "../../config/db";
import { ship, shippedLanguages } from "../../i18n/shipped";
import { loadLanguages } from "./languages.load";

// A third language is a document, never a release.

const LANGUAGES = "query { languages { code label } }";
const UPDATE_VIEWER = `mutation($language: Locale) {
  updateViewer(input: { language: $language }) { language }
}`;

const before = shippedLanguages();
const es = (label: string): Text[] => [{ language: "es", label }];

beforeAll(async () => {
  await coreMongo.db.languages.insertMany(
    before.map(({ code, labels }, order) => ({
      _id: code,
      labels,
      order,
      retiredAt: null,
    })),
  );
  await coreMongo.db.languages.insertOne({
    _id: "es",
    labels: { en: "Spanish", fr: "Espagnol", es: "Español" },
    order: 2,
    retiredAt: null,
  });
  await loadLanguages(coreMongo);
});

afterAll(async () => {
  await coreMongo.db.languages.deleteMany({ _id: { $exists: true } });
  ship(before);
});

const definition = (title: string) => ({
  title: es(title),
  groups: [
    {
      id: "main",
      fields: [
        { id: "title", source: "title", required: true, labels: es("Título") },
      ],
    },
  ],
});

describe("a language added in the database", () => {
  test("is listed, named in the request's language", async () => {
    const { kit, owner } = await intakeKit();
    const asked = await kit
      .client(owner.token, { language: "es" })
      .call<{ languages: { code: string; label: string }[] }>(LANGUAGES);
    expect(asked.languages).toEqual([
      { code: "en", label: "English" },
      { code: "fr", label: "French" },
      { code: "es", label: "Español" },
    ]);
  });

  test("a form is created, published and read in it, and a report keeps it", async () => {
    const kit = await intakeKit();
    const { asOwner, project } = kit;
    const projectId = project.id;
    const { createForm } = await asOwner.call<{ createForm: Form }>(
      CREATE_FORM_MUTATION,
      {
        input: {
          projectId,
          name: "Informe",
          preset: "minimal",
          mainLanguage: "es",
        },
      },
    );
    // The preset's English words stand in until they are translated.
    expect(createForm.draft.groups[0]?.fields[0]?.labels).toContainEqual(
      expect.objectContaining({ language: "es" }),
    );
    const { saveFormDraft } = await asOwner.call<{ saveFormDraft: Form }>(
      SAVE_FORM_DRAFT_MUTATION,
      {
        id: createForm.id,
        projectId,
        input: {
          version: createForm.version,
          definition: definition("Contacto"),
        },
      },
    );
    await asOwner.call(PUBLISH_FORM_MUTATION, {
      id: saveFormDraft.id,
      projectId,
    });
    await giveForm(kit, createForm.id);
    const { body } = await kit.op(
      "widgetForm",
      { publicKey: kit.key.publicKey },
      { "accept-language": "es-MX" },
    );
    expect(body?.data?.["widgetForm"]).toMatchObject({
      form: { title: "Contacto" },
    });

    await kit.submit(goodReport({ locale: "es-MX" }));
    await kit.submit(goodReport({ locale: "fr-CA" }));
    await kit.submit(goodReport({ locale: "de-DE" }));
    await kit.submit(goodReport({ locale: "not a tag" }));
    const reports = await reportsOf(kit);
    expect(reports.map((report) => report["locale"]).sort()).toEqual([
      "en",
      "en",
      "es",
      "fr",
    ]);

    // Retired: refused on a new input, still read where it was stored.
    await coreMongo.db.languages.updateOne(
      { _id: "es" },
      { $set: { retiredAt: new Date() } },
    );
    await loadLanguages(coreMongo);
    const refused = await asOwner.attempt(CREATE_FORM_MUTATION, {
      input: {
        projectId,
        name: "Otro",
        preset: "minimal",
        mainLanguage: "es",
      },
    });
    expect(refused.errors?.[0]?.extensions?.fields).toEqual([
      expect.objectContaining({
        path: "mainLanguage",
        code: "languages.errors.unshipped",
      }),
    ]);
    const { form } = await asOwner.call<{ form: Form }>(FORM_QUERY, {
      id: createForm.id,
      projectId,
    });
    expect(form.mainLanguage).toBe("es");
    const again = await asOwner.attempt(SAVE_FORM_DRAFT_MUTATION, {
      id: form.id,
      projectId,
      input: {
        version: form.version,
        definition: definition("Contacto 2"),
      },
    });
    expect(again.errors).toBeUndefined();
  }, 30_000);

  test("an unknown one is refused with the code, a shipped one is kept", async () => {
    const { asOwner } = await intakeKit();
    const unknown = await asOwner.attempt(UPDATE_VIEWER, { language: "de" });
    expect(codeOf(unknown)).toBe("validation.errors.invalid-input");
    expect(unknown.errors?.[0]?.extensions?.fields).toEqual([
      expect.objectContaining({
        path: "language",
        code: "languages.errors.unshipped",
      }),
    ]);
    const kept = await asOwner.call<Record<string, unknown>>(UPDATE_VIEWER, {
      language: "fr",
    });
    expect(kept).toEqual({ updateViewer: { language: "fr" } });
  });
});
