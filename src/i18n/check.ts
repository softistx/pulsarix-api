import { type MessageArgument, parseMessage } from "@softistx/i18n";

// Whether a text from outside may replace another: it must be valid ICU and,
// when the English text is known, use only its placeholders. Null when fine,
// else why not.
export function problemOf(text: string, english?: string): string | null {
  // `'{` starts an ICU quote: the placeholder after it would be printed as is.
  if (/'[{}]/.test(text)) {
    return "an apostrophe before a brace quotes it in ICU: write it twice";
  }
  let used: MessageArgument[];
  try {
    used = parseMessage(text);
  } catch (error) {
    return `not a valid ICU message (${(error as Error).message})`;
  }
  if (english === undefined) return null;
  const known = parseMessage(english);
  // A language may need plural forms where English has only the number.
  const stray = used.find(
    ({ name, kind }) =>
      !known.some(
        (one) =>
          one.name === name &&
          (kind === "argument" ||
            one.kind === kind ||
            (name === "count" && kind === "plural")),
      ),
  );
  return stray ? `unknown placeholder {${stray.name}} (${stray.kind})` : null;
}
