import { defineMigration } from "@softistx/mongo/migrations";
import { type ClientSession, type Db, type Document, ObjectId } from "mongodb";
import {
  converted,
  mappingsOf,
  ofDraft,
  ofVersion,
  type ProjectFields,
} from "./2026-12-25-organisation-forms/definition";
import { organisationNames } from "./2026-12-25-organisation-forms/names";

// The account that stamps a link no account made (see core/shared/actors).
const SYSTEM = "00000000-0000-7000-8000-000000000000";

type Options = { session?: ClientSession };

async function fieldsOf(db: Db, projectId: unknown, options: Options) {
  const found = await db
    .collection("customFields")
    .find({ projectId }, options)
    .toArray();
  return new Map(found.map((f) => [String(f._id), f])) as ProjectFields;
}

async function link(db: Db, row: Document, options: Options) {
  const at = new Date();
  const { projectId, formId, ...rest } = row;
  await db.collection("projectForms").updateOne(
    { projectId, formId },
    {
      $setOnInsert: {
        tab: null,
        ...rest,
        createdAt: at,
        updatedAt: at,
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      },
    },
    { ...options, upsert: true, bypassDocumentValidation: true },
  );
}

// The forms of projects become the organisation's, each linked to its project.
async function moveForms(db: Db, options: Options) {
  const forms = db.collection("forms");
  const old = await forms
    .find({ projectId: { $exists: true } }, { ...options, sort: { _id: 1 } })
    .toArray();
  const projects = await db.collection("projects").find({}, options).toArray();
  const projectName = new Map(projects.map((p) => [String(p._id), p["name"]]));
  const moved = await forms
    .find({ projectId: { $exists: false } }, options)
    .toArray();
  const names = organisationNames(
    old.map((form) => ({
      name: form["name"],
      project: projectName.get(String(form["projectId"])) ?? "",
    })),
    moved.map((form) => form["nameKey"]),
  );
  for (const [index, form] of old.entries()) {
    const projectId = form["projectId"];
    const fields = await fieldsOf(db, projectId, options);
    const published = await db
      .collection("formVersions")
      .findOne({ _id: form["publishedVersionId"] ?? new ObjectId() }, options);
    const draft = form["draft"] ?? {};
    const definitions = [published?.["definition"] ?? {}, draft];
    const mappings = mappingsOf(definitions, fields);
    const row = { projectId, formId: form._id, mappings, unlinkedAt: null };
    await link(db, row, options);
    await forms.updateOne(
      { _id: form._id },
      {
        $set: {
          ...names[index],
          processing: "ticket",
          archivedAt: null,
          draft: converted(draft, (question) => ofDraft(question, fields)),
        },
        $unset: { projectId: "" },
      },
      { ...options, bypassDocumentValidation: true },
    );
  }
}

// Every version, of a removed form too: requests still refer to it. A removed
// form leaves an unlinked row, for its requests' suggested values.
async function moveVersions(db: Db, options: Options) {
  const versions = db.collection("formVersions");
  const old = await versions
    .find(
      { projectId: { $exists: true } },
      { ...options, sort: { formId: 1, number: -1 } },
    )
    .toArray();
  for (const version of old) {
    const { projectId, formId } = version;
    const fields = await fieldsOf(db, projectId, options);
    const definition = version["definition"] ?? {};
    const form = await db.collection("forms").findOne({ _id: formId }, options);
    if (!form) {
      const mappings = mappingsOf([definition], fields);
      const row = { projectId, formId, mappings, unlinkedAt: new Date() };
      await link(db, row, options);
    }
    await versions.updateOne(
      { _id: version._id },
      {
        $set: {
          definition: converted(definition, (q) => ofVersion(q, fields)),
        },
        $unset: { projectId: "" },
      },
      { ...options, bypassDocumentValidation: true },
    );
  }
}

// Plan §22. A form was one project's and its custom questions were project
// fields; it is now the organisation's, linked to projects, and its questions
// carry their own kind and options, mapped to those fields. Only documents
// that still have a `projectId` are read, so a second run changes nothing.
// Nothing is removed. Frozen once merged: a fix is a new migration.
export const organisationForms = defineMigration({
  id: "2026-12-25-organisation-forms",
  async up({ db, session }) {
    const options = session === undefined ? {} : { session };
    // Forms first: their mappings are read from the old published version.
    await moveForms(db, options);
    await moveVersions(db, options);
  },
  // Nothing to undo: forms linked to several projects since have no single
  // project to go back to.
  async down() {},
});
