import { defineMigration } from "@softistx/mongo/migrations";
import { type Known, migrated } from "./2026-12-26-form-codes-conditions/codes";

// Plan §22.7. Questions and custom options now have a machine code, and a limit
// by request type is a condition on `type`. Every draft and published version
// gets both: a form's versions first, then its draft, so a question keeps one
// code through them. A code or condition already there is kept, so a second run
// changes nothing. Frozen once merged: a fix is a new migration.
export const formCodesConditions = defineMigration({
  id: "2026-12-26-form-codes-conditions",
  async up({ db, session }) {
    const inSession = session === undefined ? {} : { session };
    // Written past the validator: the documents are of the previous shape.
    const raw = { ...inSession, bypassDocumentValidation: true };
    const forms = db.collection("forms");
    const versions = db.collection("formVersions");
    for await (const form of forms.find({}, inSession)) {
      const english = String(form["mainLanguage"] ?? "").startsWith("en");
      const known: Known = new Map();
      const published = await versions
        .find({ formId: form._id }, inSession)
        .sort({ number: 1 })
        .toArray();
      for (const version of published) {
        if (!version["definition"]?.groups) continue;
        const definition = migrated(version["definition"], english, known);
        await versions.updateOne(
          { _id: version._id },
          { $set: { definition } },
          raw,
        );
      }
      if (!form["draft"]?.groups) continue;
      const draft = migrated(form["draft"], english, known);
      await forms.updateOne({ _id: form._id }, { $set: { draft } }, raw);
    }
  },
  // Nothing to undo: the previous code ignores a code and a condition.
  async down() {},
});
