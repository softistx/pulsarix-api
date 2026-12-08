import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { ObjectId } from "mongodb";
import { authApp, ownerWithOrganisation } from "~/auth";
import { tenancy } from "../../config/db";
import { migrations } from "./index";

const kit = authApp();
const ID = "2026-12-07-defaulted-fields";

describe("defaulted-fields", () => {
  test("an old project gets the defaults and then takes a $set, a set value is kept, and a second run changes nothing", async () => {
    const { organisation } = await ownerWithOrganisation(kit);
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    await db.collection("nxgt_migrations").deleteOne({ _id: ID as never });
    const raw = { bypassDocumentValidation: true };
    const old = new ObjectId();
    const current = new ObjectId();
    const base = {
      description: "",
      leadId: null,
      visibility: "organisation",
      archivedAt: null,
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      createdBy: null,
      updatedBy: null,
      deletedBy: null,
    };
    await db.collection("projects").insertMany(
      [
        { _id: old, key: "OLD", name: "Old", ...base },
        {
          _id: current,
          key: "CUR",
          name: "Current",
          ...base,
          icon: "classic/duotone/house",
          previousKeys: ["PRE"],
          sprintsEnabled: true,
          sprintLengthWeeks: 3,
        },
      ],
      raw,
    );
    const result = await migrate(db, migrations);
    expect(result.applied.map((a) => a.id)).toContain(ID);
    const read = (_id: ObjectId) => db.collection("projects").findOne({ _id });
    expect(await read(old)).toMatchObject({
      icon: null,
      previousKeys: [],
      sprintsEnabled: false,
      sprintLengthWeeks: 2,
    });
    expect(await read(current)).toMatchObject({
      icon: "classic/duotone/house",
      previousKeys: ["PRE"],
      sprintsEnabled: true,
      sprintLengthWeeks: 3,
    });
    // The validator now accepts an update of the old project.
    await db
      .collection("projects")
      .updateOne({ _id: old }, { $set: { name: "Renamed" } });
    expect((await read(old))?.["name"]).toBe("Renamed");
    await db.collection("nxgt_migrations").deleteOne({ _id: ID as never });
    await migrate(db, migrations);
    expect(await read(current)).toMatchObject({ sprintLengthWeeks: 3 });
  }, 30_000);
});
