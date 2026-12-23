import { codeText, isApiKey } from "./base";
import { problemOf } from "./check";

// The texts of the database, in memory: overrides and further languages laid
// over the code's (src/core/translations loads them). For the API's own texts
// (`api`), a text that would break a message is left out and logged; the
// clients' texts (`app`, `widget`) are served as they are.

export const TEXT_SCOPES = ["api", "app", "widget"] as const;
export type TextScope = (typeof TEXT_SCOPES)[number];

export interface TextRow {
  scope: TextScope;
  key: string;
  // By language tag.
  texts: Record<string, string>;
}

type Scope = Map<string, Record<string, string>>;

let held: Record<TextScope, Scope> = emptyScopes();

function emptyScopes(): Record<TextScope, Scope> {
  return { api: new Map(), app: new Map(), widget: new Map() };
}

// The texts of an API key that may replace the code's.
function usable(
  key: string,
  texts: Record<string, string>,
  log: typeof console.warn,
): Record<string, string> {
  if (!isApiKey(key)) {
    log(`pulsarix-api: a text of an unknown key is ignored: ${key}`);
    return {};
  }
  const english = codeText(key, "en");
  return Object.fromEntries(
    Object.entries(texts).filter(([language, text]) => {
      const problem = problemOf(text, english);
      if (problem) {
        log(
          `pulsarix-api: the ${language} text of ${key} is ignored:`,
          problem,
        );
      }
      return !problem;
    }),
  );
}

export function setOverrides(
  rows: readonly TextRow[],
  log: typeof console.warn = console.warn,
): void {
  const next = emptyScopes();
  for (const { scope, key, texts } of rows) {
    next[scope].set(key, scope === "api" ? usable(key, texts, log) : texts);
  }
  held = next;
}

// The database's text of a key in exactly this language.
export function overrideOf(
  scope: TextScope,
  key: string,
  language: string,
): string | undefined {
  const texts = held[scope].get(key);
  return texts && Object.hasOwn(texts, language) ? texts[language] : undefined;
}

// What the database holds of a scope in one language, by key.
export function entriesOf(
  scope: TextScope,
  language: string,
): Record<string, string> {
  return Object.fromEntries(
    [...held[scope].keys()].sort().flatMap((key) => {
      const text = overrideOf(scope, key, language);
      return text === undefined ? [] : [[key, text]];
    }),
  );
}
