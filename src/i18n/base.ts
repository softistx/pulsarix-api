import { texts } from "./texts";
import { contentTexts } from "./texts.content";
import { documentsWords } from "./texts.documents";
import { mailTexts } from "./texts.mails";
import { noticeWords } from "./texts.notices";
import { timeTrackingWords } from "./texts.time-tracking";
import { conditionTexts } from "./texts.workflow";

// Every word the API writes, in the languages the code ships: the base the
// database's texts are laid over. `errorKeys` are those of the errors' catalogue
// (the codes), the others are mails, notices, pages, content and workflow phrases.
export const errorKeys = Object.keys(texts["en"] ?? {});

export const codeTexts: Record<"en" | "fr", Record<string, string>> = {
  en: {
    ...texts["en"],
    ...mailTexts.en,
    ...documentsWords.en,
    ...noticeWords.en,
    ...timeTrackingWords.en,
    ...contentTexts.en,
    ...conditionTexts.en,
  },
  fr: {
    ...texts["fr"],
    ...mailTexts.fr,
    ...documentsWords.fr,
    ...noticeWords.fr,
    ...timeTrackingWords.fr,
    ...contentTexts.fr,
    ...conditionTexts.fr,
  },
};

// The code's own text of a key in exactly this language.
export function codeText(key: string, language: string): string | undefined {
  if (language !== "en" && language !== "fr") return undefined;
  const all = codeTexts[language];
  return Object.hasOwn(all, key) ? all[key] : undefined;
}

export const isApiKey = (key: string) => Object.hasOwn(codeTexts.en, key);
