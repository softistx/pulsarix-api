import { afterAll, describe, expect, test } from "bun:test";
import { localQueues } from "@softistx/redis";
import { authApp, memberWith } from "~/auth";
import { definitionInput, type Form, withForms } from "~/forms";
import { codeOf } from "~/http";
import { fakeTranslator } from "~/translator";
import * as queues from "./forms.queues";
import { translationsQueued } from "./forms.translation-queue";
import { translationSetup, useTranslation } from "./forms.translation-setup";

const local = localQueues({ queues });
const queue = local.queues.formTranslationJobs;
const settings = {
  translator: fakeTranslator(),
  queue,
  monthlyCap: 1_000_000,
  now: () => new Date(),
};
const kit = authApp({ translation: settings });
afterAll(() => local.close());

const STATE = `query($id: ID!, $projectId: ID!) {
  form(id: $id, projectId: $projectId) {
    automaticTranslation
    translationProgress { language done total failed }
  }
}`;
const RETRY = `mutation($id: ID!, $projectId: ID!) {
  retryFormTranslations(id: $id, projectId: $projectId) { id }
}`;
const USAGE = `{ translationUsage { used cap reached } }`;

const waiting = async () => {
  await translationsQueued();
  const counts = await queue.counts();
  return counts.waiting + counts.delayed;
};

async function setup() {
  useTranslation(settings);
  const context = await withForms(kit);
  const created = await context.create("One");
  await translationsQueued();
  const before = await waiting();
  const form = (await context.save(created, definitionInput())).data
    ?.saveFormDraft as Form;
  const at = { id: form.id, projectId: context.project.id };
  return { ...context, form, at, before };
}

describe("queueing translations", () => {
  test("one job waits per form: a later save replaces it", async () => {
    const { form, save, before } = await setup();
    const queued = await waiting();
    expect(queued).toBeGreaterThanOrEqual(before);
    await save(form, definitionInput());
    expect(await waiting()).toBe(queued);
  });

  test("a save succeeds when the queue is down", async () => {
    const { form, save } = await setup();
    useTranslation({
      ...translationSetup(),
      queue: {
        add: () => Promise.reject(new Error("Redis is down")),
      } as never,
    });
    const saved = await save(form, definitionInput());
    await translationsQueued();
    expect(saved.data?.saveFormDraft).toBeDefined();
  });

  test("without a translator nothing is queued and the API says so", async () => {
    const { form, save, asOwner, at } = await setup();
    useTranslation({ ...settings, translator: undefined });
    const queued = await waiting();
    await save(form, definitionInput());
    expect(await waiting()).toBe(queued);
    const data = await asOwner.call<{ form: unknown }>(STATE, at);
    expect(data.form).toEqual({
      automaticTranslation: "unavailable",
      translationProgress: [{ language: "fr", done: 0, total: 2, failed: 0 }],
    });
    const refused = await asOwner.attempt(RETRY, at);
    expect(codeOf(refused)).toBe("forms.errors.translation-unavailable");
  });

  test("says a reached cap and refuses a retry then", async () => {
    const { asOwner, at } = await setup();
    const state = async () =>
      (await asOwner.call<{ form: object }>(STATE, at)).form;
    expect(await state()).toMatchObject({ automaticTranslation: "available" });
    useTranslation({ ...settings, monthlyCap: 0 });
    expect(await state()).toMatchObject({
      automaticTranslation: "cap_reached",
    });
    const refused = await asOwner.attempt(RETRY, at);
    expect(codeOf(refused)).toBe("forms.errors.translation-cap-reached");
  });

  test("retry queues the form; the usage is for administrators only", async () => {
    const { asOwner, at, owner, organisation } = await setup();
    await asOwner.call(RETRY, at);
    expect(await waiting()).toBeGreaterThan(0);
    const usage = await asOwner.call<{ translationUsage: unknown }>(USAGE);
    expect(usage.translationUsage).toEqual({
      used: 0,
      cap: 1_000_000,
      reached: false,
    });
    const member = await memberWith(
      kit,
      organisation.id,
      owner.token,
      "member",
    );
    const refused = await kit
      .client(member.token, { organisation: organisation.id })
      .attempt(USAGE);
    expect(codeOf(refused)).toBe("auth.errors.forbidden");
  });
});
