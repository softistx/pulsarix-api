import type {
  AutomaticText,
  FormDefinition,
  FormLanguage,
  HumanSource,
} from "../models";
import { textSlots } from "./paths.rules";
import { textIn } from "./publication.rules";
import {
  sourceHash,
  type TranslationState,
  translationState,
} from "./translation-state.rules";

// What a form's texts are in each language but the main one: the person's from
// the draft, else the automatic one stored beside it.

export interface Translated {
  draft: FormDefinition;
  mainLanguage: FormLanguage;
  languages: FormLanguage[];
  humanSources: HumanSource[];
}

export interface Translation {
  path: string;
  language: FormLanguage;
  state: TranslationState;
  text: string | null;
  proposal: string | null;
  reviewed: boolean;
  failure: string | null;
}

export const keyOf = (path: string, language: string) => `${language} ${path}`;

export const byKey = <T extends { path: string; language: string }>(
  rows: T[],
) => new Map(rows.map((row) => [keyOf(row.path, row.language), row]));

// The text of each path in the main language: what is there to translate.
export const sourcesOf = (definition: FormDefinition, main: FormLanguage) =>
  new Map(
    textSlots(definition).flatMap(({ path, texts }) => {
      const source = textIn(texts, main);
      return source === undefined ? [] : [[path, { source, texts }] as const];
    }),
  );

export const targetsOf = ({ languages, mainLanguage }: Translated) =>
  languages.filter((language) => language !== mainLanguage);

export function translationsOf(
  form: Translated,
  automatic: AutomaticText[],
): Translation[] {
  const entries = byKey(automatic);
  const humans = byKey(form.humanSources);
  const targets = targetsOf(form);
  return [...sourcesOf(form.draft, form.mainLanguage)].flatMap(
    ([path, { source, texts }]) =>
      targets.map((language) => {
        const key = keyOf(path, language);
        const entry = entries.get(key);
        const human = textIn(texts, language);
        const hash = sourceHash(source);
        // A person's text with no record was written against today's source.
        const stored =
          human !== undefined
            ? {
                origin: "human" as const,
                sourceHash:
                  entry?.confirmed === hash
                    ? hash
                    : (humans.get(key)?.sourceHash ?? hash),
              }
            : typeof entry?.text === "string"
              ? { origin: "automatic" as const, sourceHash: entry.sourceHash }
              : null;
        const state = translationState(stored, source);
        const reviewed =
          state === "current" &&
          (stored?.origin === "human" || entry?.reviewed === true);
        return {
          path,
          language,
          state,
          text: human ?? entry?.text ?? null,
          proposal:
            entry?.proposal?.sourceHash === hash ? entry.proposal.text : null,
          reviewed,
          failure:
            entry?.failure?.sourceHash === hash ? entry.failure.reason : null,
        };
      }),
  );
}

// What publication would show in each language, and what waits for a person.
export function translationSummary(
  form: Translated,
  automatic: AutomaticText[],
) {
  const rows = translationsOf(form, automatic);
  const of = (language: string) =>
    rows.filter((row) => row.language === language);
  const published = (row: Translation) =>
    row.reviewed || row.state === "to-review";
  const waiting = (row: Translation) =>
    row.state !== "missing" && !row.reviewed;
  return {
    complete: targetsOf(form).filter((language) =>
      of(language).every(published),
    ),
    unreviewed: targetsOf(form).filter((language) =>
      of(language).some(waiting),
    ),
  };
}

// The draft with the automatic texts readers may see: reviewed and still made
// from today's source. `added` says which they are, for `discard`.
export function withAutomatic(form: Translated, automatic: AutomaticText[]) {
  const definition = structuredClone(form.draft);
  const entries = byKey(automatic);
  const targets = targetsOf(form).toSorted();
  const added: HumanSource[] = [];
  for (const { path, source, texts } of [
    ...sourcesOf(definition, form.mainLanguage),
  ].map(([path, found]) => ({ path, ...found }))) {
    for (const language of targets) {
      const entry = entries.get(keyOf(path, language));
      if (textIn(texts, language) !== undefined) continue;
      if (typeof entry?.text !== "string" || !entry.reviewed) continue;
      if (entry.sourceHash !== sourceHash(source)) continue;
      texts.push({ language, label: entry.text });
      added.push({ path, language, sourceHash: entry.sourceHash });
    }
  }
  return { definition, added };
}
