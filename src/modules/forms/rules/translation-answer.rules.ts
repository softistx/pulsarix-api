import type { TranslatorAnswer, TranslatorRequest } from "../forms.translator";
import type { Batch } from "./translation-job.rules";

// The ids of a call are the positions: nothing of the form's shape is sent.
export const requestOf = (
  { from, to, texts }: Batch,
  glossary: TranslatorRequest["glossary"],
): TranslatorRequest => ({
  from,
  to,
  texts: texts.map(({ text }, index) => ({ id: String(index), text })),
  glossary,
});

// What the answer says of each text asked. One left out, or answered empty,
// failed, so that no job asks for it again before a retry.
export function outcomesOf(
  { to, texts }: Batch,
  { translations, failures }: Omit<TranslatorAnswer, "tokens">,
) {
  const answered = new Map(translations.map((t) => [t.id, t.text.trim()]));
  const reasons = new Map(failures.map((f) => [f.id, f.reason]));
  const rows = texts.map(({ path, sourceHash }, index) => ({
    path,
    language: to,
    sourceHash,
    text: answered.get(String(index)) ?? "",
    reason: reasons.get(String(index)) ?? "no-answer",
  }));
  return {
    results: rows
      .filter((row) => row.text)
      .map(({ reason: _, ...result }) => result),
    failures: rows
      .filter((row) => !row.text)
      .map(({ text: _, ...failure }) => failure),
  };
}
