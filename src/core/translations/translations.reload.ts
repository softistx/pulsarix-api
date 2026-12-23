import type { CoreMongo } from "../../config/db";
import { loadLanguagesAndTexts } from "./translations.load";

const EVERY_MS = 10_000;
const LOG_EVERY_MS = 60_000;

// Reads the languages and their texts again while the server runs, so that what
// is added in the database ships without a restart. A failed read keeps the last and is
// logged at most once a minute. The timer does not hold the process up.
export function watchLanguages(
  core: Pick<CoreMongo, "db">,
  { everyMs = EVERY_MS, load = loadLanguagesAndTexts, log = console.warn } = {},
) {
  let logged = 0;
  const check = async () => {
    try {
      await load(core);
    } catch (error) {
      if (Date.now() - logged < LOG_EVERY_MS) return;
      logged = Date.now();
      log(
        "pulsarix-api: the languages and texts could not be read again:",
        error,
      );
    }
  };
  const timer = setInterval(check, everyMs);
  timer.unref();
  return { check, stop: () => clearInterval(timer) };
}
