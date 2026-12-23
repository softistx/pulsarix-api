import { describe, expect, test } from "bun:test";
import { serverTranslation, translatorFrom } from "./translation";

describe("the server's translator", () => {
  test("is absent without a key", () => {
    expect(translatorFrom(undefined)).toBeUndefined();
    expect(serverTranslation.translator).toBeUndefined();
  });

  test("is built from a key, without calling anything", () => {
    expect(translatorFrom("sk-ant-not-a-real-key")?.estimate).toBeFunction();
  });
});
