import type { TranslationSetup, Translator } from "../modules/forms/public";
import { env } from "./env";
import { realtime } from "./redis";

// No translator is wired yet: translation is unavailable until one is.
const serverTranslator: Translator | undefined = undefined;

export const serverTranslation: TranslationSetup = {
  translator: serverTranslator,
  queue: realtime.queues?.formTranslationJobs,
  monthlyCap: env.TRANSLATION_MONTHLY_TOKEN_CAP,
  now: () => new Date(),
};
