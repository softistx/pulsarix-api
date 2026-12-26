import { defineMigration } from "@softistx/mongo/migrations";

// Where a form's questions are stored: its draft, and each published version.
const PLACES = [
  { collection: "forms", groups: "draft.groups" },
  { collection: "formVersions", groups: "definition.groups" },
];

// Plan §22.7. A question now holds its width in the form's grid. The validators
// require it and a read fills no default, so the questions stored before it get
// `auto`, the layout they already had. Only a question without a width is
// touched, so a second run, or a width set since, is left alone.
// Frozen once merged: a fix is a new migration.
export const formFieldWidths = defineMigration({
  id: "2026-12-26-form-field-widths",
  async up({ db, session }) {
    for (const { collection, groups } of PLACES) {
      await db.collection(collection).updateMany(
        { [`${groups}.fields`]: { $elemMatch: { width: { $exists: false } } } },
        { $set: { [`${groups}.$[].fields.$[old].width`]: "auto" } },
        {
          ...(session === undefined ? {} : { session }),
          arrayFilters: [{ "old.width": { $exists: false } }],
          // Written past the validator: the documents are of the previous shape.
          bypassDocumentValidation: true,
        },
      );
    }
  },
  // Nothing to undo: `auto` is read the same as no width.
  async down() {},
});
