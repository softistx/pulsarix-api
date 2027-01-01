import { defineMigration } from "@softistx/mongo/migrations";

// `documentSendings.message` is a field the schema defaults, so the validator
// requires it: a sending stored before it would fail any `$set`. Only a sending
// without the field is touched. Frozen once merged: a fix is a new migration.
export const sendingMessage = defineMigration({
  id: "2027-01-01-sending-message",
  async up({ db, session }) {
    await db.collection("documentSendings").updateMany(
      { message: { $exists: false } },
      { $set: { message: null } },
      // Written past the validator: the documents are of the previous shape.
      {
        ...(session === undefined ? {} : { session }),
        bypassDocumentValidation: true,
      },
    );
  },
  // Nothing to undo: a stored null is read the same as the missing field.
  async down() {},
});
