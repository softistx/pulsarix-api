import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { ObjectId } from "mongodb";
import { coreMongo } from "../../../config/db";
import { widgetKeyForms } from "./2026-12-25-widget-key-forms.migration";
import { coreMigrations } from "./index";

const ID = "2026-12-25-widget-key-forms";

describe("widget key forms", () => {
  test("turns formId into a list once, drops the old index, and undoes itself", async () => {
    const db = dbOf(coreMongo);
    const keys = db.collection<Record<string, unknown>>("widgetKeys");
    const forget = () =>
      db.collection("nxgt_migrations").deleteMany({ _id: ID as never });
    const [shown, kept] = [new ObjectId(), new ObjectId()];
    const ids = [1, 2, 3, 4].map(() => new ObjectId());
    await keys.createIndex({ formId: 1 }, { name: "widgetKeys_formId" });
    // The previous shape, which today's validator may refuse; `publicKey` is
    // unique.
    await keys.insertMany(
      [
        { _id: ids[0], publicKey: `${ID}-0`, formId: shown },
        { _id: ids[1], publicKey: `${ID}-1`, formId: null },
        { _id: ids[2], publicKey: `${ID}-2` },
        { _id: ids[3], publicKey: `${ID}-3`, formIds: [kept, shown] },
      ] as never[],
      { bypassDocumentValidation: true },
    );
    const read = async () =>
      (
        await keys
          .find({ _id: { $in: ids } }, { sort: { publicKey: 1 } })
          .toArray()
      ).map(({ formId, formIds }) => ({ formId, formIds }));
    const migrated = [[shown], [], [], [kept, shown]].map((formIds) => ({
      formIds,
    }));
    try {
      await forget();
      await migrate(db, coreMigrations);
      expect(await read()).toEqual(migrated as never);
      const indexes = await keys.listIndexes().toArray();
      expect(indexes.map(({ name }) => name)).not.toContain(
        "widgetKeys_formId",
      );
      await forget();
      await migrate(db, coreMigrations);
      expect(await read()).toEqual(migrated as never);

      await widgetKeyForms.down?.({ db, session: undefined } as never);
      expect((await read()).map(({ formId }) => formId?.toString())).toEqual([
        shown.toString(),
        undefined,
        undefined,
        kept.toString(),
      ]);
    } finally {
      await keys.deleteMany({ _id: { $in: ids } });
      await forget();
    }
  });
});
