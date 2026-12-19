import { searchFilter } from "@softistx/mongo/search";

export const MAX_SEARCH_WORDS = 4;

// The Mongo filter of a search text over `fields` (which keep the text as
// typed): its first four words must all match, in any order, each inside any
// of the fields, without regard to case or accents. `null` when the text has
// no word.
export function wordsFilter(
  query: string,
  fields: readonly string[],
): Record<string, unknown> | null {
  const filter = searchFilter(query, {
    field: fields,
    mode: "raw",
    maxWords: MAX_SEARCH_WORDS,
  });
  return Object.keys(filter).length === 0 ? null : filter;
}
