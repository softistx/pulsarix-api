import type { CoreMongo } from "../../config/db";

export type LanguageChange =
  | {
      action: "add";
      code: string;
      // The language's name by language tag, English at least.
      labels: Record<string, string>;
      // Where it is listed; kept, or put last, when left out.
      order?: number | undefined;
    }
  | { action: "retire"; code: string };

export class LanguagesService {
  constructor(private readonly core: Pick<CoreMongo, "db">) {}

  async change(change: LanguageChange): Promise<void> {
    const { languages } = this.core.db;
    const found = await languages.findFirst({ _id: change.code });
    if (change.action === "retire") {
      if (!found) throw new Error(`${change.code} is not a language`);
      await languages.update(change.code, { retiredAt: new Date() });
      return;
    }
    const { code, labels } = change;
    const order = change.order ?? found?.order ?? (await languages.count());
    const values = { labels, order, retiredAt: null };
    if (found) await languages.update(code, values);
    else await languages.createMany([{ _id: code, ...values }]);
  }
}
