import { searchKey } from "@softistx/mongo/search";
import { unshipped } from "../../core/languages";
import type { FieldIssue } from "../../core/shared/errors";

export const MAX_TERMS = 200;

// What tells two terms apart: case, accents and runs of spaces do not.
export const termKey = (term: string) => searchKey(term);

export interface TermTranslation {
  language: string;
  label: string;
}

export interface GivenTranslation {
  language: string;
  // Null drops the language; left out, it stays as it was.
  label?: string | null | undefined;
}

export interface TermValue {
  term: string;
  sourceLanguage: string;
  keepAsIs: boolean;
  translations: readonly TermTranslation[];
}

export interface TermChanges {
  term?: string | null | undefined;
  sourceLanguage?: string | null | undefined;
  keepAsIs?: boolean | null | undefined;
  translations?: readonly GivenTranslation[] | null | undefined;
}

export interface TermRow extends TermValue {
  termKey: string;
  translations: TermTranslation[];
}

const invalid = (path: string): FieldIssue => ({
  path,
  code: "validation.errors.invalid",
});

const required = (path: string): FieldIssue => ({
  path,
  code: "validation.errors.required",
});

// The translations after `given`: a language left out stays.
function mergedTranslations(
  current: readonly TermTranslation[],
  given: readonly GivenTranslation[],
  isShipped: (language: string) => boolean,
) {
  const merged = new Map(current.map((t) => [t.language, t.label]));
  const seen = new Set<string>();
  const issues: FieldIssue[] = [];
  for (const [index, { language, label }] of given.entries()) {
    const path = `translations.${index}`;
    if (seen.has(language)) issues.push(invalid(`${path}.language`));
    seen.add(language);
    if (label === null) merged.delete(language);
    if (typeof label !== "string") continue;
    if (!isShipped(language)) {
      issues.push(unshipped(`${path}.language`, language));
    }
    const trimmed = label.trim();
    if (!trimmed) issues.push(required(`${path}.label`));
    merged.set(language, trimmed);
  }
  const translations = [...merged].map(([language, label]) => ({
    language,
    label,
  }));
  return { translations, issues };
}

// The term a write stores: `current` (null for a new one) with `changes`, and
// what is wrong with it.
export function shapedTerm(
  current: TermValue | null,
  changes: TermChanges,
  isShipped: (language: string) => boolean,
): { row: TermRow; issues: FieldIssue[] } {
  const term = (changes.term ?? current?.term ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const sourceLanguage =
    changes.sourceLanguage ?? current?.sourceLanguage ?? "";
  const keepAsIs = changes.keepAsIs ?? current?.keepAsIs ?? false;
  const given = changes.translations ?? [];
  const merged = mergedTranslations(
    keepAsIs ? [] : (current?.translations ?? []),
    given,
    isShipped,
  );
  const issues = merged.issues;
  if (!termKey(term)) issues.push(required("term"));
  if (
    sourceLanguage !== current?.sourceLanguage &&
    !isShipped(sourceLanguage)
  ) {
    issues.push(unshipped("sourceLanguage", sourceLanguage));
  }
  if (merged.translations.some((t) => t.language === sourceLanguage)) {
    issues.push(invalid("translations"));
  }
  if (keepAsIs && merged.translations.length > 0) {
    issues.push(invalid("translations"));
  }
  if (!keepAsIs && merged.translations.length === 0) {
    issues.push(required("translations"));
  }
  return {
    row: {
      term,
      termKey: termKey(term),
      sourceLanguage,
      keepAsIs,
      translations: merged.translations,
    },
    issues,
  };
}

// Whether a write would change nothing.
export const sameTerm = (current: TermValue, row: TermValue) =>
  current.term === row.term &&
  current.sourceLanguage === row.sourceLanguage &&
  current.keepAsIs === row.keepAsIs &&
  current.translations.length === row.translations.length &&
  current.translations.every((t) =>
    row.translations.some(
      (other) => other.language === t.language && other.label === t.label,
    ),
  );

// What a translator is told of a term; `translation` null keeps it as it is.
export interface GlossaryEntry {
  term: string;
  translation: string | null;
}

export interface GlossaryRequest {
  from: string;
  to: string;
  texts: readonly string[];
}

// The entries that matter to one call: terms written in `from`, translated in
// `to` or kept as they are, and occurring in one of its texts.
export function relevantEntries(
  terms: readonly (TermValue & { termKey: string })[],
  { from, to, texts }: GlossaryRequest,
): GlossaryEntry[] {
  const folded = texts.map(termKey);
  return terms.flatMap((found) => {
    if (found.sourceLanguage !== from) return [];
    const translation = found.translations.find((t) => t.language === to);
    if (!found.keepAsIs && !translation) return [];
    if (!folded.some((text) => text.includes(found.termKey))) return [];
    return [{ term: found.term, translation: translation?.label ?? null }];
  });
}
