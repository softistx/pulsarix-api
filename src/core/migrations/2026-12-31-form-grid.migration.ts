import { defineMigration } from "@softistx/mongo/migrations";
import { gridded, type StoredGroup } from "./2026-12-31-form-grid/grid";

// Plan §27. A form's groups become grids: `columns` on the group, `span` and
// `newLine` on each question, chosen so that the form renders as `width` packed
// it. Drafts only: a published version is never rewritten and reads as before.
// `width` is kept, and a group that has columns is left alone, so a second run
// changes nothing. Frozen once merged: a fix is a new migration.
export const formGrid = defineMigration({
  id: "2026-12-31-form-grid",
  async up({ db, session }) {
    const inSession = session === undefined ? {} : { session };
    // Written past the validator: the documents are of the previous shape.
    const raw = { ...inSession, bypassDocumentValidation: true };
    const forms = db.collection("forms");
    for await (const form of forms.find({}, inSession)) {
      const draft = form["draft"];
      if (!draft?.groups) continue;
      const groups = (draft.groups as StoredGroup[]).map(gridded);
      await forms.updateOne(
        { _id: form._id },
        { $set: { "draft.groups": groups } },
        raw,
      );
    }
  },
  // Nothing to undo: the previous code ignores the grid.
  async down() {},
});
