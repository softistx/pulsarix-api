import type { AutomaticText, FormLanguage } from "../models";
import { textIn } from "./publication.rules";
import { sourceHash } from "./translation-state.rules";
import { emptyEntry } from "./translation-writes.rules";
import {
  byKey,
  keyOf,
  sourcesOf,
  type Translated,
  targetsOf,
} from "./translations.rules";

// What a translator's answer changes. An answer made from another source than
// today's is dropped.

export interface TranslationResult {
  path: string;
  language: FormLanguage;
  text: string;
  sourceHash: string;
}

export interface TranslationFailed {
  path: string;
  language: FormLanguage;
  reason: string;
  sourceHash: string;
}

export function withResults(
  form: Translated,
  entries: AutomaticText[],
  results: TranslationResult[],
  failures: TranslationFailed[] = [],
) {
  const sources = sourcesOf(form.draft, form.mainLanguage);
  const targets = targetsOf(form);
  const all = byKey(entries);
  const count = { stored: 0, proposed: 0, confirmed: 0, failed: 0, dropped: 0 };
  // The entry an answer is about, unless the answer is out of date.
  const placeOf = (row: {
    path: string;
    language: FormLanguage;
    sourceHash: string;
  }) => {
    const found = sources.get(row.path);
    const fresh =
      found &&
      targets.includes(row.language) &&
      sourceHash(found.source) === row.sourceHash;
    if (!fresh) return null;
    const key = keyOf(row.path, row.language);
    return {
      key,
      human: textIn(found.texts, row.language),
      entry: all.get(key) ?? emptyEntry(row.path, row.language, row.sourceHash),
    };
  };
  for (const result of results) {
    const place = placeOf(result);
    const text = result.text.trim();
    if (!place || !text) {
      count.dropped += 1;
    } else if (place.human?.trim() === text) {
      // The translator agrees with the person: nothing left to ask.
      all.set(place.key, {
        ...place.entry,
        confirmed: result.sourceHash,
        proposal: null,
        failure: null,
      });
      count.confirmed += 1;
    } else if (place.human !== undefined) {
      const proposal = { text, sourceHash: result.sourceHash };
      all.set(place.key, { ...place.entry, proposal, failure: null });
      count.proposed += 1;
    } else {
      const { entry } = place;
      const same =
        entry.text === text && entry.sourceHash === result.sourceHash;
      all.set(place.key, {
        ...entry,
        text,
        sourceHash: result.sourceHash,
        reviewed: same && entry.reviewed,
        failure: null,
      });
      count.stored += 1;
    }
  }
  for (const { reason, ...row } of failures) {
    const place = placeOf(row);
    if (!place) {
      count.dropped += 1;
      continue;
    }
    const failure = { reason, sourceHash: row.sourceHash };
    all.set(place.key, { ...place.entry, failure });
    count.failed += 1;
  }
  return { entries: [...all.values()], count };
}

// Forgets the failures of one language, or of all, so that the texts are asked
// again.
export const withoutFailures = (
  entries: AutomaticText[],
  language: FormLanguage | null,
): AutomaticText[] =>
  entries.map((entry) =>
    language === null || entry.language === language
      ? { ...entry, failure: null }
      : entry,
  );
