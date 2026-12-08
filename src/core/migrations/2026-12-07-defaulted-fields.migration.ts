import { defineMigration } from "@softistx/mongo/migrations";

// The collections' validators require every field a schema defaults, so a
// document stored before a field existed fails "Document failed validation" on
// any `$set` (the missing property, not the changed one). This writes the model
// default on the documents that lack the field, in the organisation databases:
// projects (`icon`, `previousKeys`, sprints) and client reports (the widget v3
// marks, the reporter's thread, the e-mail marks). Only a missing field is
// touched (`$exists: false`), so a second run, or a value set since, is left
// alone. The widget keys live in the core database, which this does not reach.
// Frozen once merged: a fix is a new migration.
const DEFAULTS: Record<string, Record<string, unknown>> = {
  projects: {
    icon: null,
    previousKeys: [],
    sprintsEnabled: false,
    sprintLengthWeeks: 2,
  },
  clientReports: {
    declineReasonPublic: false,
    resolvedByReporterAt: null,
    reopenedAt: null,
    reopenedFrom: null,
    reporterReadAt: null,
    clientWaiting: false,
    emailsOff: false,
    trackingTokenSealed: null,
    mailedThrough: null,
    mailedState: null,
  },
};

export const defaultedFields = defineMigration({
  id: "2026-12-07-defaulted-fields",
  async up({ db, session }) {
    // Written past the validator: the documents are of the previous shape.
    const options = {
      ...(session === undefined ? {} : { session }),
      bypassDocumentValidation: true,
    };
    for (const [name, fields] of Object.entries(DEFAULTS)) {
      for (const [field, value] of Object.entries(fields)) {
        // `$literal` keeps an empty array (or null) a value, not an expression.
        await db
          .collection(name)
          .updateMany(
            { [field]: { $exists: false } },
            [{ $set: { [field]: { $literal: value } } }],
            options,
          );
      }
    }
  },
  // Nothing to undo: a stored default is read the same as the missing field.
  async down() {},
});
