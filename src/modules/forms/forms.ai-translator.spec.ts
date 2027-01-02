import { describe, expect, test } from "bun:test";
import { AiError, type ModelAdapter } from "@softistx/ai-core";
import { fakeModel, type Turn } from "@softistx/ai-testing";
import { aiTranslator } from "./forms.ai-translator";

const request = {
  from: "en",
  to: "fr",
  texts: [
    { id: "0", text: "Hello {name}" },
    { id: "1", text: "Acme board" },
  ],
  glossary: [{ term: "Acme", translation: null }],
};

const usage = {
  inputTokens: 100,
  outputTokens: 20,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};
const turn = (...texts: string[]) => ({
  object: {
    translations: texts.map((text, i) => ({ id: `t${i + 1}`, text })),
  },
  usage,
});

// The calls of `turns`, then one cut midway: unlike fakeModel's `error`, thrown
// before any event, it first reports the usage received so far.
function cutAfter(turns: Turn[], abort?: AbortController): ModelAdapter {
  const model = fakeModel(turns);
  let calls = 0;
  return {
    provider: model.provider,
    model: model.model,
    async *stream(req, signal) {
      if (calls++ < turns.length) return yield* model.stream(req, signal);
      abort?.abort();
      yield {
        type: "usage",
        usage: { ...usage, outputTokens: 1, partial: true },
      };
      if (!abort) throw new AiError("MODEL_ERROR", "Stream cut");
    },
  };
}

describe("aiTranslator", () => {
  test("answers each text by its id, with the tokens billed", async () => {
    const model = fakeModel([turn("Bonjour {name}", "Tableau Acme")]);
    const answer = await aiTranslator(model).translate(request);

    expect(answer).toEqual({
      translations: [
        { id: "0", text: "Bonjour {name}" },
        { id: "1", text: "Tableau Acme" },
      ],
      failures: [],
      tokens: 120,
    });
    expect(JSON.stringify(model.requests)).toContain("Acme");
  });

  test("lists a text that still fails its check, tokens of both calls", async () => {
    const model = fakeModel([turn("Bonjour", "Tableau Acme"), turn("Salut")]);
    const answer = await aiTranslator(model).translate(request);

    expect(answer.translations).toEqual([{ id: "1", text: "Tableau Acme" }]);
    expect(answer.failures).toEqual([{ id: "0", reason: "placeholder" }]);
    expect(answer.tokens).toBe(240);
  });

  test("throws when a call failed and nothing was billed", async () => {
    const error = new AiError("RATE_LIMITED", "Too many requests");
    const model = fakeModel([{ error }]);

    await expect(aiTranslator(model).translate(request)).rejects.toBe(error);
  });

  test("throws a call that failed after it started, reporting nothing", async () => {
    // A 500 may have been billed: translate() charges its reservation, and the
    // job must still retry it.
    const error = new AiError("MODEL_ERROR", "Internal server error");
    const model = fakeModel([{ error }]);

    await expect(aiTranslator(model).translate(request)).rejects.toBe(error);
  });

  test("throws an abort that billed nothing", async () => {
    const translator = aiTranslator(fakeModel([turn("a", "b")]));

    await expect(
      translator.translate(request, AbortSignal.abort()),
    ).rejects.toMatchObject({ code: "ABORTED" });
  });

  test("throws an abort during the first call, reporting nothing", async () => {
    const controller = new AbortController();
    const model = fakeModel(() => {
      controller.abort();
      return turn("Bonjour {name}");
    });

    await expect(
      aiTranslator(model).translate(request, controller.signal),
    ).rejects.toMatchObject({ code: "ABORTED" });
  });

  test("throws a cut stream that translated nothing, its usage partial", async () => {
    await expect(
      aiTranslator(cutAfter([])).translate(request),
    ).rejects.toMatchObject({ code: "MODEL_ERROR" });
  });

  test("throws an abort that translated nothing, its usage partial", async () => {
    const controller = new AbortController();
    const translator = aiTranslator(cutAfter([], controller));

    await expect(
      translator.translate(request, controller.signal),
    ).rejects.toMatchObject({ code: "ABORTED" });
  });

  test("answers and bills a complete usage that translated nothing", async () => {
    const error = new AiError("RATE_LIMITED", "Too many requests");
    const model = fakeModel([turn("Bonjour", "Salut"), { error }]);
    const answer = await aiTranslator(model).translate(request);

    expect(answer.translations).toEqual([]);
    expect(answer.tokens).toBe(120);
  });

  test("keeps the texts translated before a cut, billed over its partial usage", async () => {
    const model = cutAfter([turn("Bonjour", "Tableau Acme")]);
    const translator = aiTranslator(model);
    const answer = await translator.translate(request);

    expect(answer.translations).toEqual([{ id: "1", text: "Tableau Acme" }]);
    expect(answer.failures.map(({ id }) => id)).toEqual(["0"]);
    // The cut call costs its reservation, not the 101 tokens it had reported.
    expect(answer.tokens).toBeGreaterThan(120 + 101);
    expect(answer.tokens).toBeLessThanOrEqual(translator.estimate(request));
  });

  test("answers what was billed before an abort", async () => {
    const controller = new AbortController();
    const model = fakeModel((_, index) => {
      if (index === 0) return turn("Bonjour", "Tableau Acme");
      controller.abort();
      return turn("Bonjour {name}");
    });
    const answer = await aiTranslator(model).translate(
      request,
      controller.signal,
    );

    // The aborted call reported no usage: its reservation is billed on top of
    // the first call's 120.
    expect(answer.tokens).toBeGreaterThan(120);
    expect(answer.tokens).toBeLessThanOrEqual(
      aiTranslator(model).estimate(request),
    );
    expect(answer.failures.map(({ id }) => id)).toEqual(["0"]);
  });

  test("never passes the calls its estimate covers", async () => {
    const refused = new AiError("INVALID_OUTPUT", "cut off", { usage });
    const model = fakeModel(() => ({ error: refused }));
    const many = {
      ...request,
      texts: Array.from({ length: 20 }, (_, i) => ({
        id: String(i),
        text: "Hello",
      })),
    };
    const translator = aiTranslator(model);
    const answer = await translator.translate(many);

    expect(model.requests.length).toBeLessThanOrEqual(6);
    expect(answer.failures).toHaveLength(20);
    expect(answer.tokens).toBeLessThanOrEqual(translator.estimate(many));
  });
});
