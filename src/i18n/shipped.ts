import { chainOf, FALLBACK_LANGUAGE } from "./chain";
import { catalogueOf, i18n } from "./index";

// The languages the product ships, in memory: what a request may negotiate and
// an input may name. The list is data (the `languages` collection of the core
// database, src/core/languages); English and French are what a process knows
// before it has read it. English, the fallback, is always shipped.
export interface ShippedLanguage {
  code: string;
  // The language's name in each language, English at least.
  labels: Record<string, string>;
}

const english: ShippedLanguage = {
  code: FALLBACK_LANGUAGE,
  labels: { en: "English", fr: "Anglais" },
};

let shipped: readonly ShippedLanguage[] = [
  english,
  { code: "fr", labels: { en: "French", fr: "Français" } },
];

export const shippedLanguages = () => shipped;

export const isShipped = (tag: string) =>
  shipped.some((language) => language.code === tag);

// The shipped language closest to a tag from outside (a visitor's locale): the
// tag, its base language, else English. Never a refusal.
export const shippedFor = (tag: string | null | undefined): string =>
  chainOf(tag).find(isShipped) ?? FALLBACK_LANGUAGE;

// Ships a new list: the negotiation follows it at once. A language with no
// texts of the API's own gets an empty catalogue, so its messages fall back.
export function ship(languages: readonly ShippedLanguage[]): void {
  shipped = languages.some(({ code }) => code === FALLBACK_LANGUAGE)
    ? languages
    : [english, ...languages];
  i18n.setResources(
    Object.fromEntries(
      shipped.map(({ code }) => [code, catalogueOf(code)]),
    ) as never,
  );
}
