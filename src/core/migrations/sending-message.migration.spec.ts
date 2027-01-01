import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { ObjectId } from "mongodb";
import { authApp, ownerWithOrganisation } from "~/auth";
import { forgetMigrationsFrom } from "~/migrations";
import { tenancy } from "../../config/db";
import { migrations } from "./index";

const kit = authApp();
const ID = "2027-01-01-sending-message";
const upToIt = migrations.slice(
  0,
  migrations.findIndex((m) => m.id === ID) + 1,
);

describe("sending-message", () => {
  test("a sending without a message gets null, a written one is kept, and a second run changes nothing", async () => {
    const { organisation } = await ownerWithOrganisation(kit);
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    const sendings = db.collection("documentSendings");
    const [old, typed] = [new ObjectId(), new ObjectId()];
    await sendings.insertMany(
      [{ _id: old }, { _id: typed, message: "Hello" }],
      { bypassDocumentValidation: true },
    );
    const read = async () => [
      (await sendings.findOne({ _id: old }))?.["message"],
      (await sendings.findOne({ _id: typed }))?.["message"],
    ];

    await forgetMigrationsFrom(db, ID);
    const result = await migrate(db, upToIt);
    expect(result.applied.map((a) => a.id)).toEqual([ID]);
    expect(await read()).toEqual([null, "Hello"]);

    await forgetMigrationsFrom(db, ID);
    await migrate(db, upToIt);
    expect(await read()).toEqual([null, "Hello"]);
  }, 30_000);
});
