import type { CoreMongo } from "../../config/db";
import { codeText, codeTexts } from "../../i18n/base";
import type { TextScope } from "../../i18n/overrides";
import { problemsOf } from "./translations.rules";

export interface ImportTexts {
  scope: TextScope;
  language: string;
  // By key: the text, or null to drop it.
  changes: ReadonlyMap<string, string | null>;
}

// A text to translate: the English one (the database's for the clients' scopes),
// what the code already ships, and what the database holds.
export interface ExportedText {
  en: string | null;
  shipped?: string;
  text: string | null;
}

export class TranslationsService {
  constructor(private readonly core: CoreMongo) {}

  // All or nothing: one refused text and nothing is written. Answers how many
  // texts changed.
  async import({ scope, language, changes }: ImportTexts): Promise<number> {
    const problems = problemsOf(scope, changes);
    if (problems.length > 0) {
      throw new Error(`nothing imported\n${problems.join("\n")}`);
    }
    return this.core.transaction(async (tx) => {
      const found = await tx.db.translations.findMany({ filter: { scope } });
      const held = new Map(found.map(({ key, texts }) => [key, texts]));
      let changed = 0;
      for (const [key, text] of changes) {
        const { [language]: before, ...others } = held.get(key) ?? {};
        if ((before ?? null) === text) continue;
        const texts = text === null ? others : { ...others, [language]: text };
        const _id = `${scope}:${key}`;
        const values = { scope, key, texts, updatedAt: new Date() };
        if (held.has(key)) await tx.db.translations.update(_id, values);
        else await tx.db.translations.createMany([{ _id, ...values }]);
        changed += 1;
      }
      return changed;
    });
  }

  // The texts of a scope to translate into a language, by key. The API's keys
  // are the code's; a client's are those the database holds.
  async export(
    scope: TextScope,
    language: string,
  ): Promise<Record<string, ExportedText>> {
    const found = await this.core.db.translations.findMany({
      filter: { scope },
    });
    const held = new Map(found.map(({ key, texts }) => [key, texts]));
    const keys = scope === "api" ? Object.keys(codeTexts.en) : [...held.keys()];
    return Object.fromEntries(
      keys.sort().map((key) => {
        const texts = held.get(key) ?? {};
        const api = scope === "api";
        const shipped = api ? codeText(key, language) : undefined;
        const text = {
          en: texts["en"] ?? (api ? codeText(key, "en") : undefined) ?? null,
          ...(shipped === undefined ? {} : { shipped }),
          text: texts[language] ?? null,
        };
        return [key, text];
      }),
    );
  }
}
