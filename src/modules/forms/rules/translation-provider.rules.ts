import type { TranslatorRequest } from "../forms.translator";

// The batch sizes of translate() (@softistx/ai-core) and its output rule.
const BATCH_CHARS = 4000;
const BATCH_TEXTS = 20;
const outputBound = (chars: number, texts: number) =>
  Math.min(16_000, 1024 + chars + 40 * texts);

const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

export function batchesOf({ texts }: TranslatorRequest): number {
  const chars = texts.reduce((sum, { text }) => sum + text.length, 0);
  const closed =
    Math.floor((2 * chars) / BATCH_CHARS) +
    Math.floor(texts.length / BATCH_TEXTS);
  return Math.max(1, Math.min(texts.length, 1 + closed));
}

// A batch may be asked again (a failed check) or split (an unusable answer):
// the calls are capped, so that the estimate stays a bound.
export const callsOf = (request: TranslatorRequest) =>
  2 * batchesOf(request) + 2;

// A token is at least a byte. Each call sends the rules and the tool (2000),
// the glossary, and the texts at most three times (context, then the list).
export function estimateOf(request: TranslatorRequest): number {
  const { texts, glossary } = request;
  const chars = texts.reduce((sum, { text }) => sum + text.length, 0);
  const input =
    2000 +
    bytes(glossary) +
    40 * glossary.length +
    3 * bytes(texts) +
    100 * texts.length;
  return callsOf(request) * (input + outputBound(chars, texts.length));
}

// null is a term to keep as it is.
export const glossaryOf = ({ glossary, to }: TranslatorRequest) =>
  glossary.map(({ term, translation }) =>
    translation === null
      ? { term, keep: true }
      : { term, translations: { [to]: translation } },
  );

// How translate() names a text of `{ texts: [{ id, text }] }`.
export const pathOf = (id: string) => `texts[#${id}].text`;

export const reasonOf = ({
  reason,
  code,
}: {
  reason: string;
  code?: string;
}) => (reason === "error" ? (code ?? reason) : reason);
