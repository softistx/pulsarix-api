import { describe, expect, test } from "bun:test";
import { fakeTranslator } from "~/translator";
import { startTranslationWorker } from "./forms.worker";

const off = { monthlyCap: 1, now: () => new Date() };

describe("startTranslationWorker", () => {
  test("starts nothing without a translator or a queue", () => {
    expect(
      startTranslationWorker({
        ...off,
        translator: undefined,
        queue: undefined,
      }),
    ).toBeNull();
    expect(
      startTranslationWorker({
        ...off,
        translator: fakeTranslator(),
        queue: undefined,
      }),
    ).toBeNull();
  });
});
