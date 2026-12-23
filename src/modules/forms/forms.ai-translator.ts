import { budgetExceeded, type ModelAdapter } from "@softistx/ai-core";
import { translate } from "@softistx/ai-core/translate";
import type {
  Translator,
  TranslatorAnswer,
  TranslatorRequest,
} from "./forms.translator";
import {
  callsOf,
  estimateOf,
  glossaryOf,
  pathOf,
  reasonOf,
} from "./rules/translation-provider.rules";

// Counts what each call was billed, and stops at the calls the estimate covers.
function meter(calls: number) {
  let left = calls;
  let billed = 0;
  return {
    billed: () => billed,
    async reserve(units: number) {
      if (left-- <= 0) throw budgetExceeded(units, 0);
      return {
        async record(actual: number) {
          billed += actual;
        },
      };
    },
  };
}

async function answer(
  model: ModelAdapter,
  request: TranslatorRequest,
  signal?: AbortSignal,
): Promise<TranslatorAnswer> {
  const { from, to, texts } = request;
  const ids = new Map(texts.map(({ id }) => [pathOf(id), id]));
  const budget = meter(callsOf(request));
  const done = new Map<string, string>();
  const collected = () => [...done].map(([id, text]) => ({ id, text }));
  try {
    const result = await translate(model, {
      object: { texts },
      fields: ["texts[].text"],
      from,
      to: [to],
      glossary: glossaryOf(request),
      budget,
      concurrency: 1,
      ...(signal && { signal }),
      onTexts: (batch) => {
        for (const { path, text } of batch.texts) {
          const id = ids.get(path);
          if (id !== undefined) done.set(id, text);
        }
      },
    });
    // Nothing billed, nothing translated: a throw, so that the job retries.
    if (result.error && budget.billed() === 0 && done.size === 0)
      throw result.error;
    return {
      translations: collected(),
      failures: result.failures.map((failure) => ({
        id: ids.get(failure.path) ?? failure.path,
        reason: reasonOf(failure),
      })),
      tokens: budget.billed(),
    };
  } catch (error) {
    // What was billed must be answered, not thrown.
    if (budget.billed() === 0) throw error;
    return {
      translations: collected(),
      failures: texts
        .filter(({ id }) => !done.has(id))
        .map(({ id }) => ({ id, reason: "interrupted" })),
      tokens: budget.billed(),
    };
  }
}

export const aiTranslator = (model: ModelAdapter): Translator => ({
  estimate: estimateOf,
  translate: (request, signal) => answer(model, request, signal),
});
