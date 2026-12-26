import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { ObjectId } from "mongodb";
import { authApp, ownerWithOrganisation } from "~/auth";
import { forgetMigrationsFrom } from "~/migrations";
import { tenancy } from "../../config/db";
import { migrations } from "./index";

const kit = authApp();
const ID = "2026-12-26-form-field-widths";
// Later migrations change the same documents: run no further than this one.
const upToIt = migrations.slice(
  0,
  migrations.findIndex((m) => m.id === ID) + 1,
);

const groups = [
  { id: "g1", fields: [{ id: "title" }, { id: "email", width: "half" }] },
  { id: "g2", fields: [{ id: "device" }] },
  { id: "g3", fields: [] },
];
const migrated = [
  {
    id: "g1",
    fields: [
      { id: "title", width: "auto" },
      { id: "email", width: "half" },
    ],
  },
  { id: "g2", fields: [{ id: "device", width: "auto" }] },
  { id: "g3", fields: [] },
];

describe("form-field-widths", () => {
  test("the questions of drafts and versions without a width get auto, a set one is kept, and a second run changes nothing", async () => {
    const { organisation } = await ownerWithOrganisation(kit);
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    const raw = { bypassDocumentValidation: true };
    const form = new ObjectId();
    const version = new ObjectId();
    await db
      .collection("forms")
      .insertOne({ _id: form, nameKey: "old", draft: { groups } }, raw);
    await db
      .collection("formVersions")
      .insertOne(
        { _id: version, formId: form, number: 1, definition: { groups } },
        raw,
      );
    const read = async () => ({
      draft: (await db.collection("forms").findOne({ _id: form }))?.["draft"],
      definition: (
        await db.collection("formVersions").findOne({ _id: version })
      )?.["definition"],
    });
    const expected = {
      draft: { groups: migrated },
      definition: { groups: migrated },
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
