import type {
  Translator,
  TranslatorRequest,
} from "../src/modules/forms/public";

const size = ({ texts, glossary }: TranslatorRequest) =>
  texts.reduce((sum, { text }) => sum + text.length, 0) +
  glossary.reduce(
    (sum, { term, translation }) =>
      sum + term.length + (translation?.length ?? 0),
    0,
  );

// A translator that answers `<language>:<text>` and bills a token a character.
// `during` runs inside each call, `down` makes the calls throw, and a text in
// `refused` is answered as a failure.
export function fakeTranslator() {
  const fake = {
    calls: [] as TranslatorRequest[],
    down: false,
    refused: new Set<string>(),
    during: undefined as (() => Promise<unknown>) | undefined,
    estimate: size,
    async translate(request: TranslatorRequest) {
      fake.calls.push(request);
      const during = fake.during;
      fake.during = undefined;
      await during?.();
      if (fake.down) throw new Error("the translator is down");
      const { to, texts } = request;
      const refused = texts.filter(({ text }) => fake.refused.has(text));
      return {
        translations: texts
          .filter(({ text }) => !fake.refused.has(text))
          .map(({ id, text }) => ({ id, text: `${to}:${text}` })),
        failures: refused.map(({ id }) => ({ id, reason: "too-long" })),
        tokens: size(request),
      };
    },
  };
  return fake satisfies Translator;
}
