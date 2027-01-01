import type { ObjectId } from "mongodb";
import type { FormsMongo } from "./forms.registry";
import type { AutomaticText, FormDefinition, FormDocument } from "./models";
import { humanSourcesAfter, languagesNamed, prunedEntries } from "./rules";

export async function entriesOf(mongo: FormsMongo, formId: ObjectId) {
  const found = await mongo.db.formTranslations.findFirst({ formId });
  return found?.entries ?? [];
}

export async function keepEntries(
  tx: FormsMongo,
  formId: ObjectId,
  entries: AutomaticText[],
) {
  const found = await tx.db.formTranslations.findFirst({ formId });
  if (found) await tx.db.formTranslations.update(found._id, { entries });
  else if (entries.length > 0) {
    await tx.db.formTranslations.create({ formId, entries });
  }
}

// Every write of a draft goes through here, so that the records kept beside it
// follow: the languages it names, what each person's text was written against,
// and the automatic texts that still have a place. `restored` are automatic
// texts to put back, `changes` what else the form takes. A `silent` write is
// not an author's: the form's version does not move.
export async function writeDraft(
  tx: FormsMongo,
  form: FormDocument,
  draft: FormDefinition,
  restored: AutomaticText[] = [],
  changes: Partial<
    Pick<FormDocument, "publishedVersionId" | "publishedAt">
  > = {},
  silent = false,
) {
  const languages = [...new Set([...form.languages, ...languagesNamed(draft)])];
  const humanSources = humanSourcesAfter(form, draft);
  const back = new Set(restored.map((r) => `${r.language} ${r.path}`));
  const entries = (await entriesOf(tx, form._id)).filter(
    (entry) => !back.has(`${entry.language} ${entry.path}`),
  );
  await keepEntries(
    tx,
    form._id,
    prunedEntries([...entries, ...restored], form.draft, {
      ...form,
      languages,
      draft,
    }),
  );
  return tx.db.forms.update(
    form._id,
    { ...changes, draft, languages, humanSources },
    { audit: !silent },
  );
}
