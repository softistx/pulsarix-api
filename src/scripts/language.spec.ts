import { describe, expect, test } from "bun:test";
import { parseLanguageArgs } from "./language";

describe("parseLanguageArgs", () => {
  test("adds a language with its names and place", () => {
    expect(
      parseLanguageArgs([
        "add",
        "pt-BR",
        "--label",
        "en=Portuguese",
        "--label",
        "pt-BR=Português",
        "--order",
        "3",
      ]),
    ).toEqual({
      action: "add",
      code: "pt-BR",
      labels: { en: "Portuguese", "pt-BR": "Português" },
      order: 3,
    });
  });

  test("retires one, never English", () => {
    expect(parseLanguageArgs(["retire", "es"])).toEqual({
      action: "retire",
      code: "es",
    });
    expect(() => parseLanguageArgs(["retire", "en"])).toThrow(/English/);
  });

  test("refuses a missing English name, a bad tag and another action", () => {
    expect(() => parseLanguageArgs(["add", "es"])).toThrow(/--label en/);
    expect(() => parseLanguageArgs(["add", "nope!"])).toThrow(/tag/);
    expect(() => parseLanguageArgs(["drop", "es"])).toThrow(/add or retire/);
  });
});
