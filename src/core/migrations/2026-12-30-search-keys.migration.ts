import { defineMigration } from "@softistx/mongo/migrations";
import { searchKey } from "@softistx/mongo/search";

// The unique keys stored from a name, with the field they are computed from and
// the field their unique index scopes them by.
const KEYS = [
  { collection: "forms", source: "name", key: "nameKey" },
  {
    collection: "customFields",
    source: "name",
    key: "nameKey",
    scope: "projectId",
  },
  {
    collection: "automationRules",
    source: "name",
    key: "nameKey",
    scope: "projectId",
  },
  {
    collection: "glossaryTerms",
    source: "term",
    key: "termKey",
    scope: "sourceLanguage",
  },
];

// `searchKey` of @softistx/mongo 0.37 also folds letters such as đ, ø and ł,
// so the keys stored before it are computed again from their source. Two names
// that differed by one of those letters only now fold to one key: the unique
// index takes it once, and the other document keeps its old key (nothing is
// renamed or removed). Only a key that differs is written, so a second run
// changes nothing. Frozen once merged: a fix is a new migration.
export const searchKeys = defineMigration({
  id: "2026-12-30-search-keys",
  async up({ db, session }) {
    const options = session === undefined ? {} : { session };
    for (const { collection, source, key, scope } of KEYS) {
      const documents = await db
        .collection(collection)
        .find(
          {},
          {
            ...options,
            sort: { _id: 1 },
            projection: {
              [source]: 1,
              [key]: 1,
              ...(scope && { [scope]: 1 }),
            },
          },
        )
        .toArray();
      const slot = (scoped: unknown, value: string) =>
        JSON.stringify([String(scoped), value]);
      const at = (document: (typeof documents)[number]) =>
        scope ? document[scope] : "";
      const taken = new Set(documents.map((d) => slot(at(d), String(d[key]))));
      for (const document of documents) {
        const name: unknown = document[source];
        if (typeof name !== "string") continue;
        const next = searchKey(name);
        if (next === document[key] || taken.has(slot(at(document), next))) {
          continue;
        }
        taken.add(slot(at(document), next));
        await db
          .collection(collection)
          .updateOne(
            { _id: document._id },
            { $set: { [key]: next } },
            { ...options, bypassDocumentValidation: true },
          );
      }
    }
  },
  // Nothing to undo: the old fold is not kept anywhere.
  async down() {},
});
