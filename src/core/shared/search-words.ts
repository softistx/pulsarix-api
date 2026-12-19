import { foldedPattern, searchKey } from "@softistx/mongo/search";

export const MAX_SEARCH_WORDS = 4;

// The Mongo filter of a search text over `fields` (which keep the text as
// typed): its first four space-separated words must all match, in any order,
// each inside any of the fields, without regard to case or accents. A word
// keeps its punctuation (`[x]`, `(thing`, `.*` are literal). `null` when the
// text has no word.
export function wordsFilter(
  query: string,
  fields: readonly string[],
): Record<string, unknown> | null {
  const words = searchKey(query)
    .split(" ")
    .filter(Boolean)
    .slice(0, MAX_SEARCH_WORDS);
  if (words.length === 0) return null;
  return {
    $and: words.map((word) => {
      const pattern = foldedPattern(word);
      return { $or: fields.map((field) => ({ [field]: pattern })) };
    }),
  };
}
