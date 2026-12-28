import { coreMongo, tenancy } from "../../config/db";
import { realtime } from "../../config/redis";
import { organisationSuspended } from "../../core/tenancy/suspension";
import { glossaryFor } from "../glossary/public";
import type { TranslationSetup } from "./forms.translation-setup";
import { type TranslationAttempt, TranslationJobService } from "./services";

export interface QueuedTranslation {
  organisationId: string;
  formId: string;
}

// One queued job, in its organisation's database.
export async function runTranslation(
  setup: TranslationSetup,
  { organisationId, formId }: QueuedTranslation,
  attempt: TranslationAttempt,
) {
  const { translator, monthlyCap, now } = setup;
  if (!translator) return;
  // A suspended organisation is read-only: queued again once restored.
  if (await organisationSuspended(coreMongo, organisationId)) return;
  const mongo = await tenancy.databaseOf(organisationId);
  const changed = async () => {
    await realtime.channels.formTranslationsChanged.publish({
      organisationId,
      formId,
      at: now().toISOString(),
    });
  };
  await new TranslationJobService(mongo, {
    translator,
    glossary: (request) => glossaryFor(mongo, request),
    monthlyCap,
    now,
    changed,
  }).run({ formId }, attempt);
}

// Starts the worker of the form translations (the server calls it once; it is
// closed with the Redis, on stop). Without a translator or Redis nothing runs.
export function startTranslationWorker(
  setup: TranslationSetup,
  log = console.warn,
) {
  if (!setup.translator || !setup.queue) return null;
  const worker = setup.queue.work(
    ({ data, attempt, attempts, signal }) =>
      runTranslation(setup, data, {
        lastAttempt: attempt >= attempts,
        signal,
      }),
    { concurrency: 2 },
  );
  worker.on("error", (error) => log("form translations worker", error));
  return worker;
}
