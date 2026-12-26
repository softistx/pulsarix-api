import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { ObjectId } from "mongodb";
import { authApp, ownerWithOrganisation } from "~/auth";
import { forgetMigrationsFrom } from "~/migrations";
import { tenancy } from "../../config/db";
import { migrations } from "./index";

const kit = authApp();
const ID = "2026-12-25-organisation-forms";
const raw = { bypassDocumentValidation: true };

const question = (id: string, rest: object) => ({
  id,
  source: "custom",
  customFieldId: null,
  newField: null,
  customField: null,
  labels: [],
  ...rest,
});
const definition = (...fields: object[]) => ({
  title: [],
  intro: [],
  thanks: [],
  groups: [{ id: "g", title: [], help: [], types: [], fields }],
});
const fieldsOf = (document: unknown) =>
  (document as { groups: { fields: Record<string, unknown>[] }[] }).groups[0]
    ?.fields ?? [];

describe("organisation-forms", () => {
  test("a project's forms move to the organisation, linked and mapped, once", async () => {
    const { organisation } = await ownerWithOrganisation(kit);
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    await forgetMigrationsFrom(db, ID);
    const [alpha, beta] = [new ObjectId(), new ObjectId()];
    await db.collection("projects").insertMany(
      [
        { _id: alpha, key: "ALP", name: "Alpha" },
        { _id: beta, key: "BET", name: "Beta" },
      ],
      raw,
    );
    const colour = "#112233";
    const option = { id: new ObjectId(), label: "Web", colour };
    const field = new ObjectId();
    await db.collection("customFields").insertOne(
      {
        _id: field,
        projectId: alpha,
        name: "Area",
        nameKey: "area",
        kind: "singleChoice",
        options: [option],
        archivedAt: null,
      },
      raw,
    );
    const [first, second, gone] = [
      new ObjectId(),
      new ObjectId(),
      new ObjectId(),
    ];
    const published = new ObjectId();
    const mapped = question("q1", { customFieldId: field.toHexString() });
    const pending = question("q2", {
      newField: { name: null, kind: "number", options: [] },
    });
    await db.collection("forms").insertMany(
      [
        {
          _id: first,
          projectId: alpha,
          name: "Support",
          nameKey: "support",
          publishedVersionId: published,
          draft: definition(mapped, pending),
        },
        {
          _id: second,
          projectId: beta,
          name: "Support",
          nameKey: "support",
          publishedVersionId: null,
          draft: definition(),
        },
      ],
      raw,
    );
    await db.collection("formVersions").insertMany(
      [
        {
          _id: published,
          projectId: alpha,
          formId: first,
          number: 1,
          definition: definition(mapped),
        },
        {
          projectId: alpha,
          formId: gone,
          number: 1,
          definition: definition(mapped),
        },
      ],
      raw,
    );

    const result = await migrate(db, migrations);
    expect(result.applied.map((a) => a.id)).toContain(ID);

    const forms = await db
      .collection("forms")
      .find()
      .sort({ _id: 1 })
      .toArray();
    expect(forms.map((f) => f["name"])).toEqual([
      "Support (Alpha)",
      "Support (Beta)",
    ]);
    expect(forms[0]).not.toHaveProperty("projectId");
    expect(forms[0]?.["processing"]).toBe("ticket");
    const options = [{ id: option.id.toHexString(), label: "Web", colour }];
    const [one, two] = fieldsOf(forms[0]?.["draft"]);
    expect(one).toMatchObject({ kind: "singleChoice", options });
    expect(one).not.toHaveProperty("customFieldId");
    expect(two).toMatchObject({ kind: "number", options: [] });

    const version = await db
      .collection("formVersions")
      .findOne({ _id: published });
    expect(version).not.toHaveProperty("projectId");
    expect(fieldsOf(version?.["definition"])[0]).toMatchObject({
      kind: "singleChoice",
      options,
    });

    const links = db.collection("projectForms");
    const mapping = {
      questionId: "q1",
      customFieldId: field,
      options: [
        { optionId: option.id.toHexString(), fieldOptionId: option.id },
      ],
    };
    const linked = await links.findOne({ formId: first });
    expect(linked?.["projectId"]).toEqual(alpha);
    expect(linked?.["unlinkedAt"]).toBeNull();
    expect(linked?.["mappings"]).toEqual([mapping]);
    const removed = await links.findOne({ formId: gone });
    expect(removed?.["unlinkedAt"]).toBeInstanceOf(Date);
    expect(await links.countDocuments()).toBe(3);

    await forgetMigrationsFrom(db, ID);
    await migrate(db, migrations);
    expect(await links.countDocuments()).toBe(3);
    const again = await db.collection("forms").findOne({ _id: first });
    expect(again?.["name"]).toBe("Support (Alpha)");
  }, 30_000);
});
