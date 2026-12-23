import { afterAll, describe, expect, test } from "bun:test";
import { setOverrides } from "../../i18n/overrides";
import { changesOfFile, problemsOf, textCatalogue } from "./translations.rules";

afterAll(() => setOverrides([]));

describe("changesOfFile", () => {
  test("reads texts, exported entries and removals, not the untranslated", () => {
    const file = { a: "x", b: { en: "y", text: "z" }, c: null, d: "" };
    expect([...changesOfFile(file)]).toEqual([
      ["a", "x"],
      ["b", "z"],
      ["c", null],
    ]);
    expect([...changesOfFile({ e: { en: "y", text: null } })]).toEqual([
      ["e", null],
    ]);
  });

  test("refuses another shape", () => {
    expect(() => changesOfFile([])).toThrow(/JSON object/);
    expect(() => changesOfFile({ a: 1 })).toThrow(/"a"/);
  });
});

describe("problemsOf", () => {
  const of = (scope: "api" | "widget", key: string, text: string) =>
    problemsOf(scope, new Map([[key, text]]));

  test("checks the API's keys and placeholders", () => {
    expect(of("api", "mail.invitation.hello", "Hola {name}")).toEqual([]);
    expect(of("api", "nope", "x")).toHaveLength(1);
    expect(of("api", "mail.invitation.hello", "{other}")).toHaveLength(1);
  });

  test("checks a client's text only as a message", () => {
    expect(of("widget", "anything", "{any}")).toEqual([]);
    expect(of("widget", "anything", "{broken")).toHaveLength(1);
  });
});

describe("textCatalogue", () => {
  test("versions one language's texts alone", () => {
    setOverrides([{ scope: "app", key: "a", texts: { es: "uno", pt: "um" } }]);
    const first = textCatalogue("app", "es");
    expect(first.entries).toEqual({ a: "uno" });
    setOverrides([
      { scope: "app", key: "a", texts: { es: "uno", pt: "dois" } },
    ]);
    expect(textCatalogue("app", "es").version).toBe(first.version);
  });
});
