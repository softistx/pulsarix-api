import { createI18n } from "@softistx/alxia-i18n";
import { chainOf, FALLBACK_LANGUAGE } from "./chain";
import type { ErrorCode } from "./codes";
import { texts } from "./texts";

type Catalogue = { [key: string]: string | Catalogue };

// "a.b.c": text -> { a: { b: { c: text } } }, the nesting the catalogues take.
function nest(flat: Record<string, string>): Catalogue {
  const root: Catalogue = {};
  for (const [key, text] of Object.entries(flat)) {
    const path = key.split(".");
    const leaf = path.pop() as string;
    let node = root;
    for (const part of path) {
      const next = node[part];
      if (typeof next === "object") {
        node = next;
      } else {
        const created: Catalogue = {};
        node[part] = created;
        node = created;
      }
    }
    node[leaf] = text;
  }
  return root;
}

// The API's own texts in a language: none for a language it was not written in
// yet, which the chain answers in another.
export const catalogueOf = (language: string): Catalogue =>
  nest(Object.hasOwn(texts, language) ? (texts[language] ?? {}) : {});

export { FALLBACK_LANGUAGE } from "./chain";

// The request's language: `Accept-Language` first, then the `lang` query, then
// the `language` cookie, among the shipped languages (./shipped). `i18n.t()`
// translates in it anywhere in the request, an error's message included.
export const i18n = createI18n<ErrorCode, string>({
  languages: ["en", "fr"],
  fallback: FALLBACK_LANGUAGE,
  fallbacks: (language) => chainOf(language),
  order: ["header", "query", "cookie"],
});

i18n.setResources({ en: catalogueOf("en"), fr: catalogueOf("fr") } as never);
