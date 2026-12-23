import type { realtime } from "../../config/redis";
import type { Translator } from "./forms.translator";

// What translating a form in the background needs, given by the app at start
// (`createApp`). Without a translator or a queue (no REDIS_URL), nothing is
// queued and the API says translation is unavailable.
export interface TranslationSetup {
  translator: Translator | undefined;
  queue: NonNullable<typeof realtime.queues>["formTranslationJobs"] | undefined;
  // Tokens an organisation may spend in a calendar month (UTC).
  monthlyCap: number;
  now: () => Date;
}

let current: TranslationSetup | undefined;

export function useTranslation(setup: TranslationSetup) {
  current = setup;
}

export function translationSetup(): TranslationSetup {
  if (!current) throw new Error("useTranslation was not called");
  return current;
}

export const translationAvailable = ({ translator, queue }: TranslationSetup) =>
  translator !== undefined && queue !== undefined;
