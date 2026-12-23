import { describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import {
  DELETE_FORM_MUTATION,
  definitionInput,
  en,
  type Form,
  PUBLISH_FORM_MUTATION,
  REVIEW_TRANSLATIONS_MUTATION,
  withForms,
} from "~/forms";
import { ALWAYS_TRANSLATE_MUTATION, correction } from "~/glossary";
import { Archive } from "~/projects";
import { fakeTranslator } from "~/translator";
import { tenancy } from "../../../config/db";
import type { TranslationSetup } from "../forms.translation-setup";
import { runTranslation } from "../forms.worker";
import { TranslationsService } from "./translations.service";

const kit = authApp();

async function setup(monthlyCap = 1_000_000) {
  const context = await withForms(kit);
  const { organisation, project, create, save, read } = context;
  const created = await create("One");
  const saved = await save(created, definitionInput());
  const form = saved.data?.saveFormDraft as Form;
  const translator = fakeTranslator();
  const month = { now: new Date("2026-03-10T12:00:00Z") };
  const settings: TranslationSetup = {
    translator,
    queue: undefined,
    monthlyCap,
    now: () => month.now,
  };
  const run = (lastAttempt = false) =>
    runTranslation(
      settings,
      {
        organisationId: organisation.id,
        projectId: project.id,
        formId: form.id,
      },
      { lastAttempt },
    );
  const french = async () =>
    (await read(form.id)).translations.filter((row) => row.language === "fr");
  const usage = async () =>
    (await tenancy.databaseOf(organisation.id)).db.translationUsage.findMany();
  return { ...context, form, translator, month, run, french, usage };
}

const retitled = (label: string) => ({
  ...definitionInput(),
  title: en(label),
});

describe("a translation job", () => {
  test("sends the glossary terms that occur in the texts", async () => {
    const { run, translator, asOwner, usage } = await setup();
    for (const [term, label] of [
      ["CONTACT", "Nous joindre"],
      ["Invoice", "Facture"],
    ]) {
      await asOwner.call(ALWAYS_TRANSLATE_MUTATION, {
        input: correction(term as string, label as string),
      });
    }
    await run();
    expect(translator.calls.map((call) => call.glossary)).toEqual([
      [{ term: "CONTACT", translation: "Nous joindre" }],
    ]);
    // 15 characters of text and 19 of glossary.
    expect((await usage()).map((row) => row.tokens)).toEqual([34]);
  });

  test("does not translate again because a term changed", async () => {
    const { run, translator, asOwner } = await setup();
    await run();
    await asOwner.call(ALWAYS_TRANSLATE_MUTATION, {
      input: correction("Title", "Intitulé"),
    });
    await run();
    expect(translator.calls).toHaveLength(1);
  });

  test("stores what waits, sends the texts only and asks nothing twice", async () => {
    const { run, translator, french, form, read, usage } = await setup();
    await run();
    expect((await french()).map((row) => row.text)).toEqual([
      "fr:Contact us",
      "fr:Title",
    ]);
    expect(translator.calls).toEqual([
      {
        from: "en",
        to: "fr",
        texts: [
          { id: "0", text: "Contact us" },
          { id: "1", text: "Title" },
        ],
        glossary: [],
      },
    ]);
    expect((await read(form.id)).version).toBe(form.version);
    expect(await usage()).toMatchObject([
      { _id: "2026-03", tokens: 15, reserved: 0 },
    ]);
    await run();
    expect(translator.calls).toHaveLength(1);
  });

  test("a save during the run drops the old answer and translates the new text", async () => {
    const { run, translator, french, form, save } = await setup();
    translator.during = () => save(form, retitled("Write to us"));
    await run();
    expect(translator.calls).toHaveLength(2);
    expect(translator.calls[1]?.texts).toEqual([
      { id: "0", text: "Write to us" },
    ]);
    expect((await french())[0]).toMatchObject({
      state: "current",
      text: "fr:Write to us",
    });
  });

  test("keeps a person's text and proposes beside it", async () => {
    const { run, french, form, save } = await setup();
    const mine = definitionInput();
    mine.title = [...mine.title, { language: "fr", label: "Écrivez-nous" }];
    const written = (await save(form, mine)).data?.saveFormDraft as Form;
    await save(written, { ...mine, title: [...en("Reach us"), mine.title[1]] });
    await run();
    expect((await french())[0]).toMatchObject({
      text: "Écrivez-nous",
      proposal: "fr:Reach us",
      state: "to_review",
    });
  });

  test("retries a failing translator, then keeps the reason", async () => {
    const { run, translator, french, usage } = await setup();
    translator.down = true;
    await expect(run()).rejects.toThrow("the translator is down");
    expect((await french()).map((row) => row.failure)).toEqual([null, null]);
    await run(true);
    expect((await french()).map((row) => row.failure)).toEqual([
      "translator-error",
      "translator-error",
    ]);
    expect(await usage()).toMatchObject([{ tokens: 0, reserved: 0 }]);
  });

  test("asks once for a text the translator agrees with the person on", async () => {
    const { run, translator, french, form, save, read, asOwner, project } =
      await setup();
    const mine = (title: string) => ({
      ...definitionInput(),
      title: [...en(title), { language: "fr", label: "fr:Talk to us" }],
    });
    const first = await save(form, mine("Contact us"));
    const second = await save(
      first.data?.saveFormDraft as Form,
      mine("Talk to us"),
    );
    const saved = second.data?.saveFormDraft as Form;
    expect(await french()).toMatchObject([{ state: "to_review" }, {}]);
    await run();
    await run();
    expect(translator.calls).toHaveLength(1);
    const confirmed = { state: "current", reviewed: true, proposal: null };
    expect((await french())[0]).toMatchObject(confirmed);
    const at = { id: form.id, projectId: project.id };
    await asOwner.call(REVIEW_TRANSLATIONS_MUTATION, {
      ...at,
      language: "fr",
    });
    expect((await read(form.id)).version).toBe(saved.version);
    await asOwner.call(PUBLISH_FORM_MUTATION, at);
    expect((await french())[0]).toMatchObject(confirmed);
  });

  test("asks again for a failed text once it is retried", async () => {
    const { run, translator, french, form, project, organisation } =
      await setup();
    translator.refused.add("Title");
    await run();
    await run();
    expect(translator.calls).toHaveLength(1);
    expect((await french())[1]?.failure).toBe("too-long");
    translator.refused.clear();
    const mongo = await tenancy.databaseOf(organisation.id);
    await new TranslationsService(mongo).retry(form.id, project.id, "fr");
    await run();
    expect((await french())[1]).toMatchObject({
      text: "fr:Title",
      failure: null,
    });
  });

  test("sends nothing past the cap, until the next month", async () => {
    const { run, translator, french, month, usage, form, save } =
      await setup(15);
    await run();
    expect(translator.calls).toHaveLength(1);
    await save(form, retitled("Write to us"));
    await run();
    expect(translator.calls).toHaveLength(1);
    expect(await usage()).toMatchObject([{ tokens: 15, stoppedAt: 15 }]);
    month.now = new Date("2026-04-01T00:00:00Z");
    await run();
    expect(translator.calls).toHaveLength(2);
    expect((await french())[0]?.text).toBe("fr:Write to us");
  });

  test("ends quietly when the form is deleted during the call", async () => {
    const { run, translator, asOwner, form, project } = await setup();
    translator.during = () =>
      asOwner.call(DELETE_FORM_MUTATION, {
        id: form.id,
        projectId: project.id,
      });
    await run();
    expect(translator.calls).toHaveLength(1);
  });

  test("stores nothing in a project archived during the call", async () => {
    const { run, translator, asOwner, project, french } = await setup();
    translator.during = () => asOwner.call(Archive, { id: project.id });
    await run();
    expect(translator.calls).toHaveLength(1);
    expect((await french()).map((row) => row.text)).toEqual([null, null]);
  });
});
