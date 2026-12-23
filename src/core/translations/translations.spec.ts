import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { CREATE_FORM_MUTATION, type Form } from "~/forms";
import { codeOfBody, intakeKit } from "~/intake";
import { coreMongo } from "../../config/db";
import { setOverrides } from "../../i18n/overrides";
import { ship, shippedLanguages } from "../../i18n/shipped";
import { invitationMail } from "../invitations/invitations.mail";
import { loadLanguagesAndTexts } from "./translations.load";
import { TranslationsService } from "./translations.service";

// A third language, its texts included, is documents: never a release. A key
// `pt-BR` lacks is read in `pt`, then in English.

const UPDATE_VIEWER = `mutation($language: Locale) {
  updateViewer(input: { language: $language }) { language }
}`;
const CATALOGUE = `query($scope: TextScope!, $language: Locale!) {
  textCatalogue(scope: $scope, language: $language) { language version entries }
}`;

interface Catalogue {
  language: string;
  version: string;
  entries: Record<string, string>;
}

const before = shippedLanguages();
const service = new TranslationsService(coreMongo);
const changes = (texts: Record<string, string>) =>
  new Map(Object.entries(texts));

beforeAll(async () => {
  const added = [...before, { code: "pt-BR", labels: { en: "Portuguese" } }];
  await coreMongo.db.languages.createMany(
    added.map(({ code, labels }, order) => ({
      _id: code,
      labels,
      order,
      retiredAt: null,
    })),
  );
  await service.import({
    scope: "api",
    language: "pt-BR",
    changes: changes({
      "languages.errors.unshipped": "O idioma {language} não está disponível.",
      "mail.invitation.hello": "Olá {name},",
      "preset.label.title": "Resumo",
    }),
  });
  await service.import({
    scope: "api",
    language: "pt",
    changes: changes({ "mail.invitation.action": "Aceitar o convite" }),
  });
  await service.import({
    scope: "widget",
    language: "pt-BR",
    changes: changes({ "form.send": "Enviar" }),
  });
  await loadLanguagesAndTexts(coreMongo);
});

afterAll(async () => {
  await coreMongo.db.languages.deleteMany({ _id: { $exists: true } });
  await coreMongo.db.translations.deleteMany({ _id: { $exists: true } });
  setOverrides([]);
  ship(before);
});

describe("a third language from the database", () => {
  test("words an error message", async () => {
    const { kit, owner } = await intakeKit();
    const refused = await kit
      .client(owner.token, { language: "pt-BR" })
      .attempt(UPDATE_VIEWER, { language: "de" });
    expect(refused.errors?.[0]?.extensions?.["fields"]).toEqual([
      expect.objectContaining({ message: "O idioma de não está disponível." }),
    ]);
  });

  test("words a mail, a missing key read in pt then English", () => {
    const mail = invitationMail({
      locale: "pt-BR",
      name: "Ada",
      organisation: "Acme",
      role: "member",
      link: "https://app.pulsarix.test/invitation/x",
      expiresAt: new Date("2027-01-01"),
    });
    expect(mail.text).toContain("Olá Ada,");
    expect(mail.text).toContain("Aceitar o convite: https://");
    expect(mail.text).toContain("Acme invites you to join pulsarix");
    expect(mail.subject).toBe("Invitation to join Acme on pulsarix");
  });

  test("words a form made from a preset", async () => {
    const { asOwner, project } = await intakeKit();
    const { createForm } = await asOwner.call<{ createForm: Form }>(
      CREATE_FORM_MUTATION,
      {
        input: {
          projectId: project.id,
          name: "Contato",
          preset: "minimal",
          mainLanguage: "pt-BR",
        },
      },
    );
    expect(createForm.draft.groups[0]?.fields[0]?.labels).toContainEqual(
      expect.objectContaining({ language: "pt-BR", label: "Resumo" }),
    );
  });

  test("serves a client its catalogue, versioned", async () => {
    const { kit, owner } = await intakeKit();
    const read = async (language: string) => {
      const { textCatalogue } = await kit
        .client(owner.token)
        .call<{ textCatalogue: Catalogue }>(CATALOGUE, {
          scope: "widget",
          language,
        });
      return textCatalogue;
    };
    const first = await read("pt-BR");
    expect(first).toMatchObject({
      language: "pt-BR",
      entries: { "form.send": "Enviar" },
    });
    // The API's own texts are not a scope to ask for.
    const api = await kit
      .client(owner.token)
      .attempt(CATALOGUE, { scope: "api", language: "pt-BR" });
    expect(api.errors).toBeDefined();
    expect((await read("de")).entries).toEqual({});

    await service.import({
      scope: "widget",
      language: "pt-BR",
      changes: changes({ "form.send": "Mandar" }),
    });
    await loadLanguagesAndTexts(coreMongo);
    expect((await read("pt-BR")).version).not.toBe(first.version);
  });

  test("serves the widget its catalogue on the public endpoint", async () => {
    const kit = await intakeKit();
    const asked = { publicKey: kit.key.publicKey, language: "pt-BR" };
    const { body } = await kit.op("widgetTexts", asked);
    expect(body?.data?.["widgetTexts"]).toMatchObject({
      language: "pt-BR",
      entries: { "form.send": expect.any(String) },
    });
    const elsewhere = await kit.op("widgetTexts", asked, {
      origin: "https://elsewhere.test",
    });
    expect(elsewhere.body?.data?.["widgetTexts"]).toBeUndefined();
    const unknown = await kit.op("widgetTexts", {
      ...asked,
      publicKey: "nope",
    });
    expect(codeOfBody(unknown.body)).toBe("intake.errors.unknown-key");
  });
});
