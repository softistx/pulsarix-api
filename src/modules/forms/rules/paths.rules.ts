import type { FormChoice, FormDefinition, LocalizedText } from "../models";
import { blocksOf } from "./blocks.rules";

// Where each list of texts sits, by item ids and never by position, so that a
// key survives a reorder: `title`, `groups[#g1].fields[#f2].labels`.

export interface TextSlot {
  path: string;
  texts: LocalizedText[];
}

const choiceSlots = (choices: FormChoice[], at: string): TextSlot[] =>
  choices.map(({ id, labels }) => ({
    path: `${at}[#${id}].labels`,
    texts: labels,
  }));

export const textSlots = (definition: FormDefinition): TextSlot[] => [
  { path: "title", texts: definition.title },
  { path: "intro", texts: definition.intro },
  { path: "thanks", texts: definition.thanks },
  ...definition.groups.flatMap((group) => {
    const at = `groups[#${group.id}]`;
    return [
      { path: `${at}.title`, texts: group.title },
      { path: `${at}.help`, texts: group.help },
      ...group.fields.flatMap((field) => {
        const of = `${at}.fields[#${field.id}]`;
        return [
          { path: `${of}.labels`, texts: field.labels },
          { path: `${of}.helps`, texts: field.helps },
          ...choiceSlots(field.choices, `${of}.choices`),
          ...choiceSlots(field.optionLabels, `${of}.optionLabels`),
        ];
      }),
      ...blocksOf(group).map(({ id, texts }) => ({
        path: `${at}.blocks[#${id}].texts`,
        texts,
      })),
    ];
  }),
];
