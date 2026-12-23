import { textFor } from "../../../i18n/chain";
import type { FormDefinition, FormLanguage, LocalizedText } from "../models";
import { textSlots } from "./paths.rules";

// Every list of texts a definition holds.
export const textLists = (definition: FormDefinition): LocalizedText[][] =>
  textSlots(definition).map(({ texts }) => texts);

// The languages a definition already names: one retired since may stay on it.
export const languagesNamed = (definition: FormDefinition): Set<FormLanguage> =>
  new Set(textLists(definition).flatMap((list) => list.map((t) => t.language)));

// Gives each list that has texts one in the main language, so that a form made
// from words written in English and French is complete in another: the closest
// of them by the chain, to be translated.
export function fillMain(
  definition: FormDefinition,
  main: FormLanguage,
): FormDefinition {
  for (const list of textLists(definition)) {
    if (list.length === 0 || list.some((t) => t.language === main)) continue;
    const label = textFor(list, main);
    if (label !== undefined) list.push({ language: main, label });
  }
  return definition;
}
