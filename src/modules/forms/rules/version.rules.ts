import type { FormDefinition } from "../models";
import { blocksOf, orderOf } from "./blocks.rules";
import { gridded } from "./grid-conversion.rules";
import { textSlots } from "./paths.rules";

// What a draft and the version published from it have to do with each other.

// Both read as grids, so that a draft converted since its version was published
// is not a change. The flag the conversion sets is the draft's own note.
const comparable = (definition: FormDefinition) => ({
  ...definition,
  groups: definition.groups.map((group) => {
    const { mixedWidths: _, ...rest } = gridded(group);
    return { ...rest, blocks: blocksOf(group), order: orderOf(group) };
  }),
});

export const differs = (draft: FormDefinition, published: FormDefinition) =>
  !Bun.deepEquals(comparable(draft), comparable(published));

// The definition without the texts listed: a version's automatic ones, which
// are not the draft's to hold.
export function without(
  definition: FormDefinition,
  texts: { path: string; language: string }[],
): FormDefinition {
  const copy = structuredClone(definition);
  const gone = new Set(texts.map((t) => `${t.language} ${t.path}`));
  for (const slot of textSlots(copy)) {
    for (let at = slot.texts.length - 1; at >= 0; at--) {
      const language = slot.texts[at]?.language;
      if (gone.has(`${language} ${slot.path}`)) slot.texts.splice(at, 1);
    }
  }
  return copy;
}
