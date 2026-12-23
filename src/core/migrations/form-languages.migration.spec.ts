import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { ObjectId } from "mongodb";
import { authApp, ownerWithOrganisation } from "~/auth";
import { forgetMigrationsFrom } from "~/migrations";
import { tenancy } from "../../config/db";
import { sourceHash } from "../../modules/forms/rules/translation-state.rules";
import { migrations } from "./index";

const kit = authApp();
const ID = "2026-12-23-form-languages";

describe("form-languages", () => {
  test("a form takes its draft's languages and each text's source, once", async () => {
    const { organisation } = await ownerWithOrganisation(kit);
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    await forgetMigrationsFrom(db, ID);
    const raw = { bypassDocumentValidation: true };
    const _id = new ObjectId();
    const en = { language: "en", label: "Hello" };
    const es = { language: "es", label: "Hola" };
    await db.collection("forms").insertOne(
      {
        _id,
        projectId: new ObjectId(),
        name: "Old",
        nameKey: "old",
        mainLanguage: "en",
        draft: {
          title: [en, es],
          intro: [],
          thanks: [],
          groups: [
            {
              id: "g",
              title: [],
              help: [es],
              fields: [
                {
                  id: "f",
                  labels: [en],
                  helps: [],
                  choices: [{ id: "bug", labels: [en, es] }],
                  optionLabels: [],
                },
              ],
            },
          ],
        },
      },
      raw,
    );
    await db
      .collection("formVersions")
      .insertOne({ formId: _id, number: 1 }, raw);

    const result = await migrate(db, migrations);
    expect(result.applied.map((a) => a.id)).toContain(ID);
    const form = await db.collection("forms").findOne({ _id });
    expect(form?.["languages"]).toEqual(["en", "es"]);
    const hash = sourceHash("Hello");
    expect(form?.["humanSources"]).toEqual([
      { path: "title", language: "es", sourceHash: hash },
      {
        path: "groups[#g].fields[#f].choices[#bug].labels",
        language: "es",
        sourceHash: hash,
      },
    ]);
    const version = await db
      .collection("formVersions")
      .findOne({ formId: _id });
    expect(version?.["automatic"]).toEqual([]);

    await db
      .collection("forms")
      .updateOne({ _id }, { $set: { languages: ["en"] } }, raw);
    await forgetMigrationsFrom(db, ID);
    await migrate(db, migrations);
    const again = await db.collection("forms").findOne({ _id });
    expect(again?.["languages"]).toEqual(["en"]);
  }, 30_000);
});
