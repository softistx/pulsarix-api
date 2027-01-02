import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { ObjectId } from "mongodb";
import { authApp, ownerWithOrganisation } from "~/auth";
import { forgetMigrationsFrom } from "~/migrations";
import { tenancy } from "../../config/db";
import { migrations } from "./index";

const kit = authApp();
const ID = "2027-01-02-form-online-since";
const upToIt = migrations.slice(
  0,
  migrations.findIndex((m) => m.id === ID) + 1,
);

describe("form-online-since", () => {
  test("a published form is online since its first version, a draft never was, a written one is kept", async () => {
    const { organisation } = await ownerWithOrganisation(kit);
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    const forms = db.collection("forms");
    const [published, draft, typed] = [
      new ObjectId(),
      new ObjectId(),
      new ObjectId(),
    ];
    const [first, second] = [new Date("2026-01-01"), new Date("2026-02-01")];
    const written = new Date("2026-03-01");
    await forms.insertMany(
      [
        { _id: published, nameKey: "a" },
        { _id: draft, nameKey: "b" },
        { _id: typed, nameKey: "c", onlineSince: written, offlineAt: null },
      ],
      { bypassDocumentValidation: true },
    );
    await db.collection("formVersions").insertMany(
      [
        { formId: published, number: 2, publishedAt: second },
        { formId: published, number: 1, publishedAt: first },
        { formId: typed, number: 1, publishedAt: first },
      ],
      { bypassDocumentValidation: true },
    );
    const read = async () =>
      Promise.all(
        [published, draft, typed].map(async (_id) => {
          const form = await forms.findOne({ _id });
          return [form?.["onlineSince"], form?.["offlineAt"]];
        }),
      );
    const expected = [
      [first, null],
      [null, null],
      [written, null],
    ];

    await forgetMigrationsFrom(db, ID);
    const result = await migrate(db, upToIt);
    expect(result.applied.map((a) => a.id)).toEqual([ID]);
    expect(await read()).toEqual(expected);

    await forgetMigrationsFrom(db, ID);
    await migrate(db, upToIt);
    expect(await read()).toEqual(expected);
  }, 30_000);
});
