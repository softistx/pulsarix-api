import { defineMigration } from "@softistx/mongo/migrations";

// Seeds the languages the product shipped before they were data: English and
// French. An upsert that only sets on insert, so a second run changes nothing
// and a language renamed or retired since stays so.
const SEED = [
  { _id: "en", labels: { en: "English", fr: "Anglais" }, order: 0 },
  { _id: "fr", labels: { en: "French", fr: "Français" }, order: 1 },
];

export const languagesSeed = defineMigration({
  id: "2026-12-23-languages",
  async up({ db, session }) {
    const options = {
      ...(session === undefined ? {} : { session }),
      upsert: true,
      bypassDocumentValidation: true,
    };
    for (const { _id, ...rest } of SEED) {
      await db
        .collection("languages")
        .updateOne(
          { _id: _id as never },
          { $setOnInsert: { ...rest, retiredAt: null } },
          options,
        );
    }
  },
  async down({ db, session }) {
    await db
      .collection("languages")
      .deleteMany(
        { _id: { $in: SEED.map(({ _id }) => _id) as never[] } },
        session === undefined ? {} : { session },
      );
  },
});
