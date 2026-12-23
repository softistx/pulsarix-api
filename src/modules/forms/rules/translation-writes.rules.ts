import type {
  AutomaticText,
  FormDefinition,
  FormLanguage,
  HumanSource,
} from "../models";
import { textIn } from "./publication.rules";
import { sourceHash } from "./translation-state.rules";
import {
  byKey,
  keyOf,
  sourcesOf,
  type Translated,
  targetsOf,
} from "./translations.rules";

// What a write leaves of the records kept beside the draft.

// The source each person's text of `after` was written against: an untouched
// text keeps the one it had (with no record, the source of the draft before),
// a new or changed one takes today's.
export function humanSourcesAfter(
  before: Translated,
  after: FormDefinition,
): HumanSource[] {
  const main = before.mainLanguage;
  const old = sourcesOf(before.draft, main);
  const recorded = byKey(before.humanSources);
  return [...sourcesOf(after, main)].flatMap(([path, { source, texts }]) =>
    texts
      .filter(({ language }) => language !== main)
      .map(({ language, label }) => {
        const had = old.get(path);
        const kept = had && textIn(had.texts, language) === label;
        const hash = kept
          ? (recorded.get(keyOf(path, language))?.sourceHash ??
            sourceHash(had.source))
          : sourceHash(source);
        return { path, language, sourceHash: hash };
      }),
  );
}

export const emptyEntry = (
  path: string,
  language: FormLanguage,
  hash: string,
): AutomaticText => ({
  path,
  language,
  text: null,
  sourceHash: hash,
  reviewed: false,
  proposal: null,
  confirmed: null,
  failure: null,
});

// The rows under the paths a publication renamed.
export const renamed = <T extends { path: string }>(
  rows: T[],
  renames: ReadonlyMap<string, string>,
): T[] =>
  rows.map((row) => ({ ...row, path: renames.get(row.path) ?? row.path }));

const holdsSomething = (entry: AutomaticText) =>
  entry.text !== null ||
  entry.proposal !== null ||
  entry.failure !== null ||
  typeof entry.confirmed === "string";

// A confirmation was of a person's text, and goes with it.
function withoutPerson(entry: AutomaticText): AutomaticText[] {
  if (typeof entry.confirmed !== "string") return [entry];
  const kept = { ...entry, confirmed: null };
  return holdsSomething(kept) ? [kept] : [];
}

// The automatic entries `after` still has a place for. A person's text takes
// the place of the automatic one; its proposal and confirmation go once the
// text changes.
export function prunedEntries(
  entries: AutomaticText[],
  before: FormDefinition,
  after: Translated,
): AutomaticText[] {
  const sources = sourcesOf(after.draft, after.mainLanguage);
  const old = sourcesOf(before, after.mainLanguage);
  const targets = targetsOf(after);
  return entries.flatMap((entry) => {
    const found = sources.get(entry.path);
    if (!found || !targets.includes(entry.language)) return [];
    const human = textIn(found.texts, entry.language);
    if (human === undefined) return withoutPerson(entry);
    const had = old.get(entry.path);
    if (!had || textIn(had.texts, entry.language) !== human) return [];
    const kept = { ...entry, text: null, reviewed: false };
    return holdsSomething(kept) ? [kept] : [];
  });
}

// The entries and person's records once `language` is reviewed: every automatic
// text and every person's text kept, accepted against today's source.
export function reviewedIn(
  form: Translated,
  entries: AutomaticText[],
  language: FormLanguage,
) {
  const sources = sourcesOf(form.draft, form.mainLanguage);
  const hashOf = (path: string) => {
    const found = sources.get(path);
    return found && sourceHash(found.source);
  };
  // A confirmed text waits for nothing: its record stays, and so the form.
  const confirmed = new Set(
    entries
      .filter((entry) => entry.confirmed === hashOf(entry.path))
      .map((entry) => keyOf(entry.path, entry.language)),
  );
  const humanSources = form.humanSources.map((row) =>
    row.language === language && !confirmed.has(keyOf(row.path, row.language))
      ? { ...row, sourceHash: hashOf(row.path) ?? row.sourceHash }
      : row,
  );
  const reviewed = entries.flatMap((entry) => {
    if (entry.language !== language) return [entry];
    const hash = hashOf(entry.path);
    if (hash === undefined) return [];
    if (entry.text === null) {
      return entry.confirmed === hash
        ? [{ ...entry, proposal: null, failure: null }]
        : [];
    }
    return [
      {
        ...entry,
        sourceHash: hash,
        reviewed: true,
        proposal: null,
        failure: null,
      },
    ];
  });
  return { entries: reviewed, humanSources };
}
