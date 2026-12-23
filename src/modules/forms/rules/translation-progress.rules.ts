import type { FormLanguage } from "../models";
import type { Translation } from "./translations.rules";

export interface TranslationProgress {
  language: FormLanguage;
  done: number;
  total: number;
  failed: number;
}

// Per language but the main one: the texts that need nothing from the
// translator (current, or a person's with its proposal), and those that failed.
export function progressOf(
  languages: FormLanguage[],
  rows: Translation[],
): TranslationProgress[] {
  return languages.map((language) => {
    const of = rows.filter((row) => row.language === language);
    return {
      language,
      total: of.length,
      done: of.filter((row) => row.state === "current" || row.proposal !== null)
        .length,
      failed: of.filter((row) => row.failure !== null).length,
    };
  });
}
