import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { ObjectId } from "mongodb";
import { authApp, ownerWithOrganisation } from "~/auth";
import { forgetMigrationsFrom } from "~/migrations";
import { tenancy } from "../../config/db";
import { migrations } from "./index";

const kit = authApp();
const ID = "2026-12-26-form-codes-conditions";
// Later migrations change the same documents: run no further than this one.
const upToIt = migrations.slice(
  0,
  migrations.findIndex((m) => m.id === ID) + 1,
);

const en = (label: string) => [{ language: "en", label }];
const choice = {
  id: "os",
  source: "custom",
  kind: "singleChoice",
  labels: en("Operating system"),
  options: [
    { id: "o1", label: "macOS" },
    { id: "o2", label: "Linux" },
  ],
};
const onBugs = {
  match: "all",
  rules: [{ question: "type", operator: "in", values: ["bug"] }],
};

const before = (label: string) => ({
  groups: [
    {
      id: "g1",
      types: ["bug"],
      fields: [
        { id: "a", source: "description", types: [] },
        { ...choice, labels: en(label), types: ["bug"] },
      ],
    },
    { id: "g2", types: [], fields: [{ id: "n", source: "custom", types: [] }] },
  ],
});

const after = (label: string) => ({
  groups: [
    {
      id: "g1",
      condition: onBugs,
      fields: [
        {
          id: "a",
          code: "description",
          source: "description",
          options: [],
          condition: null,
        },
        {
          ...choice,
          code: "operating_system",
          labels: en(label),
          options: [
            { id: "o1", code: "macos", label: "macOS" },
            { id: "o2", code: "linux", label: "Linux" },
          ],
          condition: onBugs,
        },
      ],
    },
    {
      id: "g2",
      condition: null,
      fields: [
        {
          id: "n",
          code: "question_1",
          source: "custom",
          options: [],
          condition: null,
        },
      ],
    },
  ],
});

describe("form-codes-conditions", () => {
  test("drafts and versions get codes and conditions for their types, one code per question through them, and a second run changes nothing", async () => {
    const { organisation } = await ownerWithOrganisation(kit);
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    const raw = { bypassDocumentValidation: true };
    const form = new ObjectId();
    const version = new ObjectId();
    await db.collection("forms").insertOne(
      {
        _id: form,
        nameKey: "old",
        mainLanguage: "en",
        draft: before("System"),
      },
      raw,
    );
    await db.collection("formVersions").insertOne(
      {
        _id: version,
        formId: form,
        number: 1,
        definition: before("Operating system"),
      },
      raw,
    );
    const read = async () => ({
      draft: (await db.collection("forms").findOne({ _id: form }))?.["draft"],
      definition: (
        await db.collection("formVersions").findOne({ _id: version })
      )?.["definition"],
    });
    const expected = {
      draft: after("System"),
      definition: after("Operating system"),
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
