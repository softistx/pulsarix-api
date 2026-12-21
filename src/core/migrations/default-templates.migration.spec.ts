import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { ObjectId } from "mongodb";
import { authApp, ownerWithOrganisation } from "~/auth";
import { tenancy } from "../../config/db";
import { migrations } from "./index";

const kit = authApp();
const ID = "2026-12-21-default-templates";

describe("default-templates", () => {
  test("a project gets the Bug and Story templates, one that has a template keeps it, and a second run changes nothing", async () => {
    const { organisation } = await ownerWithOrganisation(kit);
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    await db.collection("nxgt_migrations").deleteOne({ _id: ID as never });
    await db.collection("issueTemplates").deleteMany({});
    const raw = { bypassDocumentValidation: true };
    const stamp = {
      createdAt: new Date(),
      updatedAt: new Date(),
      createdBy: null,
      updatedBy: null,
      deletedBy: null,
    };
    const [bare, edited] = [new ObjectId(), new ObjectId()];
    await db
      .collection("settings")
      .updateOne(
        { _id: "main" as never },
        { $set: { defaultLocale: "fr", ...stamp } },
        { upsert: true, ...raw },
      );
    await db.collection("projects").insertMany(
      [bare, edited].map((_id, i) => ({
        _id,
        key: `TP${i}`,
        name: `Old ${i}`,
        description: "",
        leadId: null,
        visibility: "organisation",
        archivedAt: null,
        icon: null,
        previousKeys: [],
        sprintsEnabled: false,
        sprintLengthWeeks: 2,
        version: 1,
        ...stamp,
      })),
      raw,
    );
    await db.collection("issueTemplates").insertOne(
      {
        projectId: edited,
        type: "bug",
        description: "Mine",
        priority: "high",
        labelIds: [],
        ...stamp,
      },
      raw,
    );
    const result = await migrate(db, migrations);
    expect(result.applied.map((a) => a.id)).toContain(ID);
    const of = (projectId: ObjectId) =>
      db.collection("issueTemplates").find({ projectId }).toArray();
    const fresh = await of(bare);
    expect(fresh.map((t) => t["type"]).sort()).toEqual(["bug", "story"]);
    expect(fresh.find((t) => t["type"] === "bug")?.["description"]).toContain(
      "Étapes pour reproduire",
    );
    const mine = await of(edited);
    expect(mine.find((t) => t["type"] === "bug")).toMatchObject({
      description: "Mine",
      priority: "high",
    });
    expect(mine.map((t) => t["type"]).sort()).toEqual(["bug", "story"]);
    const before = await db.collection("issueTemplates").countDocuments({});
    await db.collection("nxgt_migrations").deleteOne({ _id: ID as never });
    await migrate(db, migrations);
    expect(await db.collection("issueTemplates").countDocuments({})).toBe(
      before,
    );
    expect(
      (await of(edited)).find((t) => t["type"] === "bug")?.["description"],
    ).toBe("Mine");
  }, 30_000);
});
