import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { ObjectId } from "mongodb";
import { authApp, ownerWithOrganisation } from "~/auth";
import { forgetMigrationsFrom } from "~/migrations";
import { tenancy } from "../../config/db";
import { migrations } from "./index";

const kit = authApp();
const ID = "2026-12-30-search-keys";
// Later migrations may change the same documents: run no further than this one.
const upToIt = migrations.slice(
  0,
  migrations.findIndex((m) => m.id === ID) + 1,
);

describe("search-keys", () => {
  test("old keys are recomputed, one that would collide is kept, and a second run changes nothing", async () => {
    const { organisation } = await ownerWithOrganisation(kit);
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    const raw = { bypassDocumentValidation: true };
    const projectId = new ObjectId();
    const other = new ObjectId();
    await db.collection("forms").insertMany(
      [
        { name: "Đơn", nameKey: "đon" },
        { name: "Device", nameKey: "device" },
      ],
      raw,
    );
    await db.collection("customFields").insertMany(
      [
        { projectId, name: "Da", nameKey: "da" },
        { projectId, name: "Đa", nameKey: "đa" },
        { projectId: other, name: "Đa", nameKey: "đa" },
      ],
      raw,
    );
    await db
      .collection("automationRules")
      .insertOne({ projectId, name: "Łódź", nameKey: "łodz" }, raw);
    await db
      .collection("glossaryTerms")
      .insertOne({ sourceLanguage: "en", term: "Øre", termKey: "øre" }, raw);
    const keys = async (collection: string, key = "nameKey") =>
      (
        await db
          .collection(collection)
          .find({}, { sort: { _id: 1 } })
          .toArray()
      ).map((d) => d[key]);
    const read = async () => ({
      forms: await keys("forms"),
      fields: await keys("customFields"),
      rules: await keys("automationRules"),
      terms: await keys("glossaryTerms", "termKey"),
    });
    const expected = {
      forms: ["don", "device"],
      fields: ["da", "đa", "da"],
      rules: ["lodz"],
      terms: ["ore"],
    };

    await forgetMigrationsFrom(db, ID);
    const result = await migrate(db, upToIt);
    expect(result.applied.map((a) => a.id)).toEqual([ID]);
    expect(await read()).toEqual(expected);

    await forgetMigrationsFrom(db, ID);
    await migrate(db, upToIt);
    expect(await read()).toEqual(expected);
  }, 30_000);
});
