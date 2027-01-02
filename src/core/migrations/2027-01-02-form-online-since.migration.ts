import { defineMigration } from "@softistx/mongo/migrations";

// `forms.offlineAt` and `forms.onlineSince` are fields the schema defaults, so
// the validator requires them: a form stored before would fail any `$set`. A
// published one was online since its first version; only a form without
// `onlineSince` is touched. Frozen once merged: a fix is a new migration.
export const formOnlineSince = defineMigration({
  id: "2027-01-02-form-online-since",
  async up({ db, session }) {
    // Written past the validator: the documents are of the previous shape.
    const options = {
      ...(session === undefined ? {} : { session }),
      bypassDocumentValidation: true,
    };
    const forms = db.collection("forms");
    const firsts = await db
      .collection("formVersions")
      .aggregate(
        [{ $group: { _id: "$formId", at: { $min: "$publishedAt" } } }],
        session === undefined ? {} : { session },
      )
      .toArray();
    for (const first of firsts) {
      await forms.updateOne(
        { _id: first["_id"], onlineSince: { $exists: false } },
        { $set: { onlineSince: first["at"], offlineAt: null } },
        options,
      );
    }
    await forms.updateMany(
      { onlineSince: { $exists: false } },
      { $set: { onlineSince: null, offlineAt: null } },
      options,
    );
  },
  // Nothing to undo: the previous code reads neither field.
  async down() {},
});
