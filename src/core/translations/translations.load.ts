import type { CoreMongo } from "../../config/db";
import { setOverrides } from "../../i18n/overrides";
import { ship, shippedLanguages } from "../../i18n/shipped";
import { loadLanguages } from "../languages";

// What was last read from each database: how many texts, and the latest write.
const read = new WeakMap<object, string>();

// Reads the database's texts into memory, when they changed since the last
// read: only the count and the latest document are asked for otherwise. An
// empty read keeps what the process knows.
export async function loadTranslations(core: Pick<CoreMongo, "db">) {
  const { translations } = core.db;
  const [count, latest] = await Promise.all([
    translations.count(),
    translations.findMany({ sort: { updatedAt: -1 }, limit: 1 }),
  ]);
  const [last] = latest;
  if (!last) return;
  const stamp = `${count}:${last.updatedAt.getTime()}`;
  if (read.get(core.db) === stamp) return;
  setOverrides(await translations.findMany({}));
  read.set(core.db, stamp);
  // The errors' catalogues are built from the texts.
  ship(shippedLanguages());
}

// The languages, then their texts: at boot and on each reload.
export async function loadLanguagesAndTexts(core: Pick<CoreMongo, "db">) {
  await loadLanguages(core);
  await loadTranslations(core);
}
