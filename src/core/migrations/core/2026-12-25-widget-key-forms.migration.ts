import { defineMigration } from "@softistx/mongo/migrations";

// A widget key shows a list of forms: `formId: X` becomes `formIds: [X]`, a
// null or missing one `[]` (the built-in form), and the index on `formId` goes.
// Outside a transaction, which takes no index drop: a second run changes
// nothing, a key already holding a list is left alone.
const OLD_INDEX = "widgetKeys_formId";
// IndexNotFound, and NamespaceNotFound for a database with no key yet.
const ABSENT = [27, 26];

export const widgetKeyForms = defineMigration({
  id: "2026-12-25-widget-key-forms",
  transaction: false,
  async up({ db }) {
    const keys = db.collection("widgetKeys");
    await keys.updateMany(
      { formIds: { $exists: false } },
      [
        {
          $set: {
            formIds: {
              $cond: [{ $ifNull: ["$formId", false] }, ["$formId"], []],
            },
          },
        },
        { $unset: "formId" },
      ],
      { bypassDocumentValidation: true },
    );
    await keys.dropIndex(OLD_INDEX).catch((error: { code?: number }) => {
      if (!ABSENT.includes(error.code ?? 0)) throw error;
    });
  },
  // The first form of each list is the one an older version shows.
  async down({ db }) {
    await db
      .collection("widgetKeys")
      .updateMany(
        { formIds: { $exists: true } },
        [
          { $set: { formId: { $ifNull: [{ $first: "$formIds" }, null] } } },
          { $unset: "formIds" },
        ],
        { bypassDocumentValidation: true },
      );
  },
});
