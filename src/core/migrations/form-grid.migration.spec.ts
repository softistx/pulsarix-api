import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { ObjectId } from "mongodb";
import { authApp, ownerWithOrganisation } from "~/auth";
import { forgetMigrationsFrom } from "~/migrations";
import { tenancy } from "../../config/db";
import { gridded as live } from "../../modules/forms/rules/grid-conversion.rules";
import { gridded, type StoredGroup } from "./2026-12-31-form-grid/grid";
import { migrations } from "./index";

const kit = authApp();
const ID = "2026-12-31-form-grid";
// Later migrations change the same documents: run no further than this one.
const upToIt = migrations.slice(
  0,
  migrations.findIndex((m) => m.id === ID) + 1,
);

const widths = ["auto", "third", "half", "twoThirds", "full"] as const;
const short = (id: string, width: (typeof widths)[number]) => ({
  id,
  source: "custom" as const,
  kind: "text" as const,
  multiline: false,
  options: [],
  hidden: false,
  width,
});

const before = [
  { id: "g1", fields: [short("a", "half"), short("b", "half")] },
  { id: "g2", fields: [short("c", "third"), short("d", "half")] },
  { id: "g3", fields: [] },
];
const cell = (span: number, newLine = false) => ({ span, newLine });
const after = [
  {
    id: "g1",
    columns: 2,
    mixedWidths: false,
    fields: [
      { ...short("a", "half"), ...cell(1) },
      { ...short("b", "half"), ...cell(1) },
    ],
  },
  {
    id: "g2",
    columns: 3,
    mixedWidths: true,
    fields: [
      { ...short("c", "third"), ...cell(1) },
      { ...short("d", "half"), ...cell(1, true) },
    ],
  },
  { id: "g3", columns: 1, mixedWidths: false, fields: [] },
];

describe("form-grid", () => {
  test("drafts become grids, versions are not touched, and a second run changes nothing", async () => {
    const { organisation } = await ownerWithOrganisation(kit);
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    const raw = { bypassDocumentValidation: true };
    const form = new ObjectId();
    const version = new ObjectId();
    const draft = { title: [], groups: before };
    await db
      .collection("forms")
      .insertOne({ _id: form, nameKey: "old", draft }, raw);
    await db
      .collection("formVersions")
      .insertOne(
        { _id: version, formId: form, number: 1, definition: draft },
        raw,
      );
    const read = async () => ({
      draft: (await db.collection("forms").findOne({ _id: form }))?.["draft"],
      definition: (
        await db.collection("formVersions").findOne({ _id: version })
      )?.["definition"],
    });
    const expected = {
      draft: { title: [], groups: after },
      definition: draft,
    };

    await forgetMigrationsFrom(db, ID);
    const result = await migrate(db, upToIt);
    expect(result.applied.map((a) => a.id)).toEqual([ID]);
    expect(await read()).toEqual(expected);

    await forgetMigrationsFrom(db, ID);
    await migrate(db, upToIt);
    expect(await read()).toEqual(expected);
  }, 30_000);

  test("converts as the forms module does, for any two or three widths", () => {
    const groups: StoredGroup[] = widths.flatMap((a) =>
      widths.flatMap((b) =>
        widths.map((c) => ({
          fields: [short("a", a), short("b", b), short("c", c)],
        })),
      ),
    );
    for (const group of groups) {
      expect(gridded(group)).toEqual(live(group as never) as never);
    }
  });
});
