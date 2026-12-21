import { defineMigration } from "@softistx/mongo/migrations";

// Gives every project the default Bug and Story templates (plan §20, A31), in
// the organisation's language (its settings' `defaultLocale`, English when
// the settings were never written). A project that already has a template for
// a type keeps it: the write is an upsert on (project, type) that only sets on
// insert, so a second run changes nothing and a template edited since stays.
// Frozen once merged: the texts below are those of the day, whatever the
// module's defaults become; a change is a new migration.
const TEXTS = {
  en: {
    bug: "## Steps to reproduce\n\n1. \n\n## Expected\n\n\n## Actual\n",
    story: "As a …\nI want …\nso that …\n\n## Acceptance criteria\n\n- \n",
  },
  fr: {
    bug: "## Étapes pour reproduire\n\n1. \n\n## Attendu\n\n\n## Obtenu\n",
    story:
      "En tant que …\nje veux …\nafin de …\n\n## Critères d'acceptation\n\n- \n",
  },
} as const;

export const defaultTemplates = defineMigration({
  id: "2026-12-21-default-templates",
  async up({ db, session }) {
    const options = {
      ...(session === undefined ? {} : { session }),
      bypassDocumentValidation: true,
    };
    const settings = await db
      .collection("settings")
      .findOne({ _id: "main" as never }, options);
    const language = settings?.["defaultLocale"] === "fr" ? "fr" : "en";
    const now = new Date();
    const projects = await db
      .collection("projects")
      .find({}, { projection: { _id: 1 }, ...options })
      .toArray();
    for (const { _id: projectId } of projects) {
      for (const type of ["bug", "story"] as const) {
        await db.collection("issueTemplates").updateOne(
          { projectId, type },
          {
            $setOnInsert: {
              projectId,
              type,
              description: TEXTS[language][type],
              priority: "none",
              labelIds: [],
              createdAt: now,
              updatedAt: now,
              createdBy: null,
              updatedBy: null,
              deletedBy: null,
            },
          },
          { ...options, upsert: true },
        );
      }
    }
  },
  // The templates are the organisation's to edit: nothing to undo.
  async down() {},
});
