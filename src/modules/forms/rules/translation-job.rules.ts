import type { FormDefinition, FormLanguage } from "../models";
import { sourceHash } from "./translation-state.rules";
import { sourcesOf, type Translation } from "./translations.rules";

export const BATCH_SIZE = 20;

// A text the translator is asked for.
export interface Wanted {
  path: string;
  sourceHash: string;
  text: string;
}

export interface Batch {
  from: FormLanguage;
  to: FormLanguage;
  texts: Wanted[];
}

// A text waits for the translator while it is missing or made from an older
// source; a person's text to review waits for a proposal. A text that failed on
// today's source waits for a retry instead.
export const awaitsTranslation = (row: Translation) =>
  row.failure === null &&
  (row.state === "missing" ||
    row.state === "outdated" ||
    (row.state === "to-review" && row.proposal === null));

export const askedKey = (to: string, path: string, hash: string) =>
  `${to} ${path} ${hash}`;

// The next call: up to `BATCH_SIZE` waiting texts of one language, leaving out
// those `asked` holds.
export function nextBatch(
  draft: FormDefinition,
  from: FormLanguage,
  rows: Translation[],
  asked: Set<string>,
): Batch | null {
  const sources = sourcesOf(draft, from);
  const waiting = rows.filter(awaitsTranslation).flatMap((row) => {
    const text = sources.get(row.path)?.source;
    if (text === undefined) return [];
    const hash = sourceHash(text);
    return asked.has(askedKey(row.language, row.path, hash))
      ? []
      : [{ to: row.language, path: row.path, sourceHash: hash, text }];
  });
  const [first] = waiting;
  if (!first) return null;
  const texts = waiting
    .filter((found) => found.to === first.to)
    .slice(0, BATCH_SIZE)
    .map(({ to: _, ...wanted }) => wanted);
  return { from, to: first.to, texts };
}
