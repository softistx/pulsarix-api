import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { coreMongo } from "../../config/db";
import { overrideOf, setOverrides } from "../../i18n/overrides";
import { ship, shippedLanguages } from "../../i18n/shipped";
import { loadTranslations } from "./translations.load";
import { TranslationsService } from "./translations.service";

const service = new TranslationsService(coreMongo);
const before = shippedLanguages();
const imports = (entries: [string, string | null][], language = "es") =>
  service.import({ scope: "app", language, changes: new Map(entries) });
const rows = () => coreMongo.db.translations.findMany({ sort: { _id: 1 } });

afterEach(async () => {
  await coreMongo.db.translations.deleteMany({ _id: { $exists: true } });
  setOverrides([]);
});
afterAll(() => ship(before));

describe("TranslationsService.import", () => {
  test("writes one document per key, a text per language", async () => {
    expect(await imports([["a", "uno"]])).toBe(1);
    expect(await imports([["a", "um"]], "pt")).toBe(1);
    expect(await imports([["a", "uno"]])).toBe(0);
    expect(await rows()).toMatchObject([
      { _id: "app:a", texts: { es: "uno", pt: "um" } },
    ]);
  });

  test("null drops the language's text, the others stay", async () => {
    await imports([["a", "uno"]]);
    await imports([["a", "um"]], "pt");
    expect(await imports([["a", null]])).toBe(1);
    expect((await rows())[0]?.texts).toEqual({ pt: "um" });
  });

  test("a text that looks like a database operator is stored as typed", async () => {
    await imports([["a", "x"]]);
    await imports([["a", "$price"]]);
    expect((await rows())[0]?.texts).toEqual({ es: "$price" });
  });

  test("one refused text and nothing is written", async () => {
    const attempt = service.import({
      scope: "api",
      language: "es",
      changes: new Map([
        ["mail.invitation.hello", "Hola {name},"],
        ["mail.invitation.action", "{stranger}"],
        ["no.such.key", "x"],
      ]),
    });
    await expect(attempt).rejects.toThrow(/nothing imported[\s\S]*stranger/);
    expect(await rows()).toEqual([]);
  });
});

describe("TranslationsService.export", () => {
  test("lists every key of the API with its English and shipped text", async () => {
    const texts = await service.export("api", "fr");
    expect(texts["mail.invitation.action"]).toEqual({
      en: "Accept the invitation",
      shipped: "Accepter l'invitation",
      text: null,
    });
  });

  test("lists a client's keys as the database holds them", async () => {
    await imports([["a", "one"]], "en");
    await imports([["a", "uno"]]);
    expect(await service.export("app", "es")).toEqual({
      a: { en: "one", text: "uno" },
    });
  });
});

describe("loadTranslations", () => {
  test("reads what changed, and keeps what it knows on an empty read", async () => {
    await imports([["a", "uno"]]);
    await loadTranslations(coreMongo);
    expect(overrideOf("app", "a", "es")).toBe("uno");
    await coreMongo.db.translations.deleteMany({ _id: { $exists: true } });
    await loadTranslations(coreMongo);
    expect(overrideOf("app", "a", "es")).toBe("uno");
  });
});
