import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { ObjectId } from "mongodb";
import { authApp } from "~/auth";
import {
  DELETE_FORM_MUTATION,
  DISCARD_FORM_DRAFT_MUTATION,
  DUPLICATE_FORM_MUTATION,
  definitionInput,
  en,
  type Form,
  fieldsOf,
  REVIEW_TRANSLATIONS_MUTATION,
  SET_FORM_LANGUAGES_MUTATION,
  TAKE_PROPOSAL_MUTATION,
  withForms,
} from "~/forms";
import { codeOf } from "~/http";
import { tenancy } from "../../../config/db";
import { sourceHash } from "../rules";
import { TranslationStoreService } from "./translation-store.service";

const kit = authApp();
const TITLE = "title";
const answer = (path: string, source: string, text: string) => ({
  path,
  language: "fr",
  text,
  sourceHash: sourceHash(source),
});
const rowOf = (form: Form, path = TITLE) =>
  form.translations.find((t) => t.path === path);
const titled = (label: string, french?: string) => ({
  ...definitionInput(),
  title: [...en(label), ...(french ? [{ language: "fr", label: french }] : [])],
});

async function setup() {
  const context = await withForms(kit);
  const { asOwner, project, organisation, create, save, read } = context;
  const mongo = await tenancy.databaseOf(organisation.id);
  const store = new TranslationStoreService(mongo);
  const created = await create("One");
  const saved = await save(created, titled("Contact us"));
  const form = saved.data?.saveFormDraft as Form;
  const at = { id: form.id, projectId: project.id };
  const put = (...results: ReturnType<typeof answer>[]) =>
    store.store({ formId: form.id, projectId: project.id, results });
  const call = async (query: string, variables: object = {}) =>
    asOwner.attempt<Record<string, Form>>(query, { ...at, ...variables });
  const saveTitle = async (label: string, french?: string) =>
    (await save(await read(form.id), titled(label, french))).data
      ?.saveFormDraft as Form;
  const publish = async () =>
    (await context.publish(form)).data?.publishForm as Form;
  return {
    ...context,
    publishOf: context.publish,
    form,
    at,
    mongo,
    store,
    put,
    call,
    saveTitle,
    publish,
  };
}

const titleOf = (form: Form) => form.published?.definition.title ?? [];

describe("translations of a form", () => {
  test("an automatic text is published once reviewed, and never changes the draft", async () => {
    const { form, put, call, read, publish, saveTitle } = await setup();
    expect(form.languages).toEqual(["en", "fr"]);
    expect(rowOf(form)?.state).toBe("missing");

    expect(await put(answer(TITLE, "Contact us", "Contactez-nous"))).toEqual({
      stored: 1,
      proposed: 0,
      confirmed: 0,
      failed: 0,
      dropped: 0,
    });
    const stored = await read(form.id);
    expect(stored.version).toBe(form.version);
    expect(stored.draft.title).toEqual(en("Contact us"));
    expect(rowOf(stored)).toMatchObject({
      state: "current",
      text: "Contactez-nous",
      reviewed: false,
    });
    expect(stored.translationSummary.unreviewed).toEqual(["fr"]);
    expect(titleOf(await publish())).toEqual(en("Contact us"));

    const reviewed = (await call(REVIEW_TRANSLATIONS_MUTATION, {
      language: "fr",
    })) as { data?: { reviewFormTranslations: Form } };
    expect(reviewed.data?.reviewFormTranslations.unpublishedChanges).toBe(true);
    const published = await publish();
    expect(titleOf(published)).toContainEqual({
      language: "fr",
      label: "Contactez-nous",
    });
    expect(published.unpublishedChanges).toBe(false);

    const discarded = await call(DISCARD_FORM_DRAFT_MUTATION);
    const back = discarded.data?.["discardFormDraft"];
    expect(back?.draft.title).toEqual(en("Contact us"));
    expect(back?.unpublishedChanges).toBe(false);
    expect(back && rowOf(back)).toMatchObject({ reviewed: true });

    const changed = await saveTitle("Write to us");
    expect(rowOf(changed)?.state).toBe("outdated");
    expect(titleOf(await publish())).toEqual(en("Write to us"));
  }, 30_000);

  test("a person's text wins, keeps its source and takes a proposal", async () => {
    const { put, call, read, form, publish, saveTitle } = await setup();
    await put(answer(TITLE, "Contact us", "Auto"));
    const mine = await saveTitle("Contact us", "Écrivez-nous");
    expect(rowOf(mine)).toMatchObject({
      state: "current",
      text: "Écrivez-nous",
      proposal: null,
      reviewed: true,
    });

    const changed = await saveTitle("Write to us", "Écrivez-nous");
    expect(rowOf(changed)?.state).toBe("to_review");
    expect(titleOf(await publish())).toContainEqual({
      language: "fr",
      label: "Écrivez-nous",
    });

    expect(await put(answer(TITLE, "Write to us", "Nouveau"))).toMatchObject({
      proposed: 1,
    });
    expect(rowOf(await read(form.id))).toMatchObject({
      text: "Écrivez-nous",
      proposal: "Nouveau",
    });
    const take = { language: "fr", path: TITLE };
    const taken = (await call(TAKE_PROPOSAL_MUTATION, take)).data?.[
      "takeFormTranslationProposal"
    ];
    expect(taken && rowOf(taken)).toMatchObject({
      state: "current",
      text: "Nouveau",
      proposal: null,
    });
    expect(codeOf(await call(TAKE_PROPOSAL_MUTATION, take))).toBe(
      "forms.errors.no-proposal",
    );
  }, 30_000);

  test("changes the languages without losing a person's text", async () => {
    const { call, put, mongo, form, saveTitle } = await setup();
    await saveTitle("Contact us", "Écrivez-nous");
    const set = (languages: string[]) =>
      call(SET_FORM_LANGUAGES_MUTATION, { languages });
    expect(codeOf(await set(["en"]))).toBe("forms.errors.language-has-texts");
    expect(codeOf(await set(["fr"]))).toBe("forms.errors.main-language");
    expect(codeOf(await set(["en", "fr", "es"]))).toBe(
      "validation.errors.invalid-input",
    );
    await saveTitle("Contact us");
    await put(answer(TITLE, "Contact us", "Auto"));
    const only = (await set(["en"])).data?.["setFormLanguages"];
    expect(only).toMatchObject({ languages: ["en"], translations: [] });
    const found = await mongo.db.formTranslations.findFirst({
      formId: new ObjectId(form.id),
    });
    expect(found?.entries).toEqual([]);
    expect(
      codeOf(await call(REVIEW_TRANSLATIONS_MUTATION, { language: "fr" })),
    ).toBe("forms.errors.language-not-listed");
  }, 30_000);

  test("a copy takes the translations, a deletion removes them", async () => {
    const { put, call, organisation, form } = await setup();
    await put(answer(TITLE, "Contact us", "Auto"));
    const copy = (await call(DUPLICATE_FORM_MUTATION, { name: "Two" })).data?.[
      "duplicateForm"
    ];
    expect(copy && rowOf(copy)?.text).toBe("Auto");
    await call(DELETE_FORM_MUTATION);
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    const left = db.collection("formTranslations");
    expect(await left.countDocuments({ formId: new ObjectId(form.id) })).toBe(
      0,
    );
  });

  test("option labels follow the project's option ids at publication", async () => {
    const context = await setup();
    const { call, create, save, project, store } = context;
    const created = await create("Options");
    const field = {
      id: "env",
      source: "custom",
      labels: en("Environment"),
      newField: {
        kind: "singleChoice",
        options: [{ id: "latest", label: "Latest" }],
      },
      optionLabels: [{ id: "latest", labels: en("Newest") }],
    };
    const drafted = (await save(created, definitionInput(field))).data
      ?.saveFormDraft as Form;
    const path = "groups[#main].fields[#env].optionLabels[#latest].labels";
    await store.store({
      formId: drafted.id,
      projectId: project.id,
      results: [answer(path, "Newest", "Dernière")],
    });
    await call(REVIEW_TRANSLATIONS_MUTATION, {
      id: drafted.id,
      language: "fr",
    });
    const published = (await context.publishOf(drafted)).data
      ?.publishForm as Form;
    const [, frozen] = fieldsOf(
      published.published?.definition ?? drafted.draft,
    );
    const [option] = frozen?.optionLabels ?? [];
    expect(option?.id).not.toBe("latest");
    expect(option?.labels).toContainEqual({
      language: "fr",
      label: "Dernière",
    });
    expect(
      rowOf(
        published,
        `groups[#main].fields[#env].optionLabels[#${option?.id}].labels`,
      ),
    ).toMatchObject({ text: "Dernière", reviewed: true });
    expect(published.unpublishedChanges).toBe(false);
  }, 30_000);
});
