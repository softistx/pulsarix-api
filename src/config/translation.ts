import { anthropic } from "@softistx/ai-anthropic";
import { aiTranslator, type TranslationSetup } from "../modules/forms/public";
import { env } from "./env";
import { realtime } from "./redis";

const TRANSLATION_MODEL = "claude-haiku-5-5";

// Without a key there is no translator: translation is unavailable.
export const translatorFrom = (apiKey: string | undefined) =>
  apiKey
    ? aiTranslator(anthropic({ apiKey, model: TRANSLATION_MODEL }))
    : undefined;

export const serverTranslation: TranslationSetup = {
  translator: translatorFrom(env.ANTHROPIC_API_KEY),
  queue: realtime.queues?.formTranslationJobs,
  monthlyCap: env.TRANSLATION_MONTHLY_TOKEN_CAP,
  now: () => new Date(),
};
