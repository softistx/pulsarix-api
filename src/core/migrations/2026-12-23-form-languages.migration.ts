import { createHash } from "node:crypto";
import { defineMigration } from "@softistx/mongo/migrations";

// Forms gain `languages` (those their draft names, and the main one) and
// `humanSources`: each text a person wrote in another language is taken as
// written from today's main-language text. Versions gain an empty `automatic`.
// Frozen once merged: the paths and the hash below are those of the day.
interface Text {
  language: string;
  label: string;
}
interface Item {
  id: string;
  labels: Text[];
}
interface Field extends Item {
  helps: Text[];
  choices: Item[];
  optionLabels: Item[];
}
interface Draft {
  title: Text[];
  intro: Text[];
  thanks: Text[];
  groups: { id: string; title: Text[]; help: Text[]; fields: Field[] }[];
}

const items = (list: Item[], at: string) =>
  list.map(({ id, labels }) => [`${at}[#${id}].labels`, labels] as const);

const slots = (draft: Draft) => [
  ["title", draft.title] as const,
  ["intro", draft.intro] as const,
  ["thanks", draft.thanks] as const,
  ...draft.groups.flatMap((group) => {
    const at = `groups[#${group.id}]`;
    return [
      [`${at}.title`, group.title] as const,
      [`${at}.help`, group.help] as const,
      ...group.fields.flatMap((field) => {
        const of = `${at}.fields[#${field.id}]`;
        return [
          [`${of}.labels`, field.labels] as const,
          [`${of}.helps`, field.helps] as const,
          ...items(field.choices, `${of}.choices`),
          ...items(field.optionLabels, `${of}.optionLabels`),
        ];
      }),
    ];
  }),
];

const hash = (source: string) =>
  createHash("sha256").update(source.trim()).digest("hex").slice(0, 32);

function recordOf(draft: Draft, main: string) {
  const languages = new Set([main]);
  const humanSources = slots(draft).flatMap(([path, texts]) => {
    const source = texts.find((t) => t.language === main)?.label;
    for (const { language } of texts) languages.add(language);
    if (source === undefined) return [];
    return texts
      .filter(({ language }) => language !== main)
      .map(({ language }) => ({ path, language, sourceHash: hash(source) }));
  });
  return { languages: [...languages], humanSources };
}

export const formLanguages = defineMigration({
  id: "2026-12-23-form-languages",
  async up({ db, session }) {
    const options = {
      ...(session === undefined ? {} : { session }),
      bypassDocumentValidation: true,
    };
    const forms = await db
      .collection("forms")
      .find({ languages: { $exists: false } }, options)
      .toArray();
    for (const { _id, draft, mainLanguage } of forms) {
      await db
        .collection("forms")
        .updateOne(
          { _id },
          { $set: recordOf(draft as Draft, mainLanguage as string) },
          options,
        );
    }
    await db
      .collection("formVersions")
      .updateMany(
        { automatic: { $exists: false } },
        { $set: { automatic: [] } },
        options,
      );
  },
});
