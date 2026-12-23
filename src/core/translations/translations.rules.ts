import { catalogueVersion } from "@softistx/alxia-i18n";
import { codeText, codeTexts } from "../../i18n/base";
import { problemOf } from "../../i18n/check";
import { entriesOf, type TextScope } from "../../i18n/overrides";

// What the database holds of a scope in one language, and the version of just
// that: it changes when one of these texts does, and only then.
export function textCatalogue(scope: TextScope, language: string) {
  const entries = entriesOf(scope, language);
  return { language, version: catalogueVersion([entries]), entries };
}

// A file of texts to import: by key, a text, or `{ text }` as the export writes
// it. `null` drops the key's text in the language; an empty text is one not yet
// translated, and is left out.
export function changesOfFile(content: unknown): Map<string, string | null> {
  if (!isRecord(content)) throw new Error("the file must hold a JSON object");
  const changes = new Map<string, string | null>();
  for (const [key, value] of Object.entries(content)) {
    const text = isRecord(value) ? value["text"] : value;
    if (text === "") continue;
    if (text !== null && typeof text !== "string") {
      throw new Error(`"${key}": expected a text or null`);
    }
    changes.set(key, text);
  }
  return changes;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Why a change cannot be imported: the API's keys and placeholders are the
// code's; the clients' texts are only checked to be valid ICU messages.
function refusalOf(
  scope: TextScope,
  key: string,
  text: string | null,
): string | null {
  if (key.length === 0 || key.length > 200) return "not a key";
  if (scope === "api" && !Object.hasOwn(codeTexts.en, key)) {
    return "the API has no text of this key";
  }
  if (text === null) return null;
  if (text.length > 10_000) return "longer than 10000 characters";
  return problemOf(text, scope === "api" ? codeText(key, "en") : undefined);
}

export function problemsOf(
  scope: TextScope,
  changes: ReadonlyMap<string, string | null>,
): string[] {
  return [...changes].flatMap(([key, text]) => {
    const problem = refusalOf(scope, key, text);
    return problem ? [`"${key}": ${problem}`] : [];
  });
}
