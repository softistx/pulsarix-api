import { IntlMessageFormat } from "intl-messageformat";
import { codeText } from "./base";
import { chainOf } from "./chain";
import { overrideOf } from "./overrides";

type Values = Record<string, string | number>;

// A message formatted in its own language's plural rules; `<` stays a
// character. Undefined when it cannot be formatted with these values.
function formatted(
  text: string,
  language: string,
  values: Values,
): string | undefined {
  try {
    const message = new IntlMessageFormat(text, language, undefined, {
      ignoreTag: true,
    });
    return message.format(values) as string;
  } catch (error) {
    console.warn(
      `pulsarix-api: a ${language} text could not be formatted:`,
      error,
    );
    return undefined;
  }
}

// The API's text of a key in exactly this language: the database's, else the
// code's. Undefined when neither has one.
export function exactText(
  key: string,
  language: string,
  values: Values = {},
): string | undefined {
  for (const text of [
    overrideOf("api", key, language),
    codeText(key, language),
  ]) {
    if (text === undefined) continue;
    const done = formatted(text, language, values);
    if (done !== undefined) return done;
  }
  return undefined;
}

// The API's text of a key for a locale: the closest language of its chain that
// has one. English, which the code has for every key, ends the chain.
export function say(key: string, locale: string, values: Values = {}): string {
  for (const language of chainOf(locale)) {
    const text = exactText(key, language, values);
    if (text !== undefined) return text;
  }
  return key;
}
