// The order a language is looked for in: each tag asked for, then what is left
// of it as its subtags drop (`fr-CA`, then `fr`), and English last.
export const FALLBACK_LANGUAGE = "en";

export function chainOf(...tags: (string | null | undefined)[]): string[] {
  const chain = new Set<string>();
  for (const tag of [...tags, FALLBACK_LANGUAGE]) {
    let rest = tag ?? "";
    while (rest) {
      chain.add(rest);
      rest = rest.slice(0, Math.max(rest.lastIndexOf("-"), 0));
    }
  }
  return [...chain];
}

// The entry of a catalogue that has one for English and maybe others: the first
// of the chain it holds, so never `undefined` and never a raw key.
export function pick<T>(
  byLanguage: { en: T } & Partial<Record<string, T>>,
  ...tags: (string | null | undefined)[]
): T {
  const found = chainOf(...tags).find((tag) => Object.hasOwn(byLanguage, tag));
  return (found === undefined ? byLanguage.en : byLanguage[found]) as T;
}

// The label of a list of texts per language, by the same chain.
export function textFor(
  texts: readonly { language: string; label: string }[],
  ...tags: (string | null | undefined)[]
): string | undefined {
  for (const tag of chainOf(...tags)) {
    const found = texts.find((text) => text.language === tag);
    if (found) return found.label;
  }
  return undefined;
}
