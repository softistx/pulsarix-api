import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { coreMongo } from "../../../config/db";
import { languagesSeed } from "./2026-12-23-languages.migration";
import { coreMigrations } from "./index";

describe("languages seed", () => {
  test("seeds English and French, leaves a retired one and an added one alone, and undoes itself", async () => {
    const db = dbOf(coreMongo);
    const languages = db.collection<Record<string, unknown>>("languages");
    const applied = db.collection("nxgt_migrations");
    // The later ones too: a pending migration cannot precede an applied one.
    const ids = coreMigrations.map((migration) => migration.id);
    const forget = () => applied.deleteMany({ _id: { $in: ids as never[] } });
    await forget();
    await languages.deleteMany({});
    const added = { _id: "es", labels: { en: "Spanish" }, order: 2 };
    await languages.insertOne(added as never, {
      bypassDocumentValidation: true,
    });
    await migrate(db, coreMigrations);
    await languages.updateOne(
      { _id: "fr" as never },
      { $set: { retiredAt: new Date(0) } },
    );
    await forget();
    await migrate(db, coreMigrations);
    const after = await languages.find({}, { sort: { order: 1 } }).toArray();
    expect(after.map(({ _id }) => String(_id))).toEqual(["en", "fr", "es"]);
    expect(after[1]?.["retiredAt"]).toEqual(new Date(0));
    expect(after[2]).toEqual(added as never);

    await languagesSeed.down?.({ db, session: undefined } as never);
    expect(await languages.countDocuments()).toBe(1);
    await languages.deleteMany({});
    await forget();
  });
});
