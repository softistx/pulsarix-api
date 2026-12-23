import { textFor } from "../../../i18n/chain";
import type { FormDefinition, FormLanguage, LocalizedText } from "../models";

// Every list of texts a definition holds.
export const textLists = (definition: FormDefinition): LocalizedText[][] => [
  definition.title,
  definition.intro,
  definition.thanks,
  ...definition.groups.flatMap((group) => [
    group.title,
    group.help,
    ...group.fields.flatMap((field) => [
      field.labels,
      field.helps,
      ...[...field.choices, ...field.optionLabels].map(({ labels }) => labels),
    ]),
  ]),
];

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
