import { afterAll, describe, expect, test } from "bun:test";
import { codeTexts } from "./base";
import { problemOf } from "./check";
import { entriesOf, setOverrides } from "./overrides";
import { exactText, say } from "./say";

const silent = () => {};

afterAll(() => setOverrides([]));

describe("the code's texts", () => {
  test("has the same keys in English and French", () => {
    expect(Object.keys(codeTexts.fr).sort()).toEqual(
      Object.keys(codeTexts.en).sort(),
    );
  });

  test("are all messages a database text could stand in for", () => {
    for (const language of ["en", "fr"] as const) {
      for (const [key, text] of Object.entries(codeTexts[language])) {
        expect([key, problemOf(text, codeTexts.en[key])]).toEqual([key, null]);
      }
    }
  });
});

describe("problemOf", () => {
  test("refuses broken messages, strangers and quoted braces", () => {
    expect(problemOf("{count")).toContain("ICU");
    expect(problemOf("{other}", "{name}")).toContain("{other}");
    expect(problemOf("l'{name}", "{name}")).toContain("apostrophe");
  });

  test("lets a language add plural forms to a number", () => {
    const plural = "{count, plural, one {#} other {#}}";
    expect(problemOf(plural, "{count}")).toBeNull();
  });
});

describe("say", () => {
  const unread = "mail.reporter.repliesLinked";

  test("reads the database first, then the code, down the chain", () => {
    setOverrides([
      { scope: "api", key: "mail.invitation.action", texts: { pt: "Aceitar" } },
    ]);
    expect(say("mail.invitation.action", "pt-BR")).toBe("Aceitar");
    expect(say("mail.invitation.action", "fr-CA")).toBe(
      "Accepter l'invitation",
    );
    expect(say("mail.invitation.action", "de")).toBe("Accept the invitation");
    expect(exactText("mail.invitation.action", "de")).toBeUndefined();
  });

  test("uses the language's plural rules and leaves markup as typed", () => {
    expect(say(unread, "en", { count: 1 })).not.toBe(
      say(unread, "en", { count: 2 }),
    );
    expect(say("mail.invitation.hello", "en", { name: "<b>" })).toBe(
      "Hello <b>,",
    );
  });

  test("a broken or foreign database text never breaks a message", () => {
    setOverrides(
      [
        {
          scope: "api",
          key: "mail.invitation.hello",
          texts: { en: "{who}", fr: "{" },
        },
        { scope: "api", key: "no.such", texts: { en: "x" } },
      ],
      silent,
    );
    expect(say("mail.invitation.hello", "fr", { name: "Ada" })).toBe(
      "Bonjour Ada,",
    );
    expect(entriesOf("api", "en")).toEqual({});
  });
});
