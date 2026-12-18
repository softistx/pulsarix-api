import { escapeRegex, searchKey } from "@softistx/mongo/search";

export const MAX_SEARCH_WORDS = 4;

// Each base letter matches its accented variants (and itself).
const VARIANTS: Record<string, string> = {
  a: "aàâäáãå",
  c: "cç",
  e: "eéèêë",
  i: "iîïíì",
  n: "nñ",
  o: "oôöóòõ",
  u: "uùûüú",
  y: "yÿý",
};

const wordPattern = (word: string) =>
  new RegExp(
    escapeRegex(word).replace(/[a-z]/g, (letter) => {
      const variants = VARIANTS[letter];
      return variants ? `[${variants}]` : letter;
    }),
    "i",
  );

// The patterns of a search text: its first four words, each matched inside
// words, without regard to case or accents.
export const searchPatterns = (query: string): RegExp[] =>
  searchKey(query)
    .split(" ")
    .filter(Boolean)
    .slice(0, MAX_SEARCH_WORDS)
    .map(wordPattern);

// The Mongo filter of a search text over `fields`: every word must match, in
// any order, each in any of the fields. `null` when the text has no word.
export function wordsFilter(
  query: string,
  fields: readonly string[],
): Record<string, unknown> | null {
  const patterns = searchPatterns(query);
  if (patterns.length === 0) return null;
  return {
    $and: patterns.map((pattern) => ({
      $or: fields.map((field) => ({ [field]: pattern })),
    })),
  };
}
