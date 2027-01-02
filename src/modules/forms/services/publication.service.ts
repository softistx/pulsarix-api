import { invalid } from "../../../core/shared/errors";
import { writingForms } from "../forms.lock";
import { writableForm } from "../forms.reads";
import type { FormsMongo } from "../forms.registry";
import { entriesOf, keepEntries } from "../forms.translation-records";
import type { FormDocument } from "../models";
import {
  prunedEntries,
  publicationIssues,
  structureIssues,
  withAutomatic,
} from "../rules";

// Publishing a form: every problem at once, or the new version and the form in
// one transaction. Every project linked to the form offers the new version.
export class PublicationService {
  constructor(private readonly mongo: FormsMongo) {}

  publish(
    id: string,
    by: string,
    version?: number | null,
  ): Promise<FormDocument> {
    return writingForms(this.mongo, async (tx) => {
      const form = await writableForm(tx, id, version);
      const issues = [
        ...structureIssues(form.draft),
        ...publicationIssues(form.draft, form.mainLanguage),
      ];
      if (issues.length > 0) throw invalid(issues);
      return this.record(tx, form, by);
    });
  }

  private async record(tx: FormsMongo, form: FormDocument, by: string) {
    const entries = await entriesOf(tx, form._id);
    const { definition, added } = withAutomatic(form, entries);
    await keepEntries(tx, form._id, prunedEntries(entries, form.draft, form));
    const before = await tx.db.formVersions.findMany({
      filter: { formId: form._id },
    });
    const publishedAt = new Date();
    const published = await tx.db.formVersions.create({
      formId: form._id,
      number: before.length + 1,
      definition,
      automatic: added,
      publishedAt,
      publishedBy: by,
    });
    // A new version neither moves `onlineSince` nor reopens an offline form.
    const first = !form.publishedVersionId;
    return tx.db.forms.update(form._id, {
      publishedVersionId: published._id,
      publishedAt,
      ...(first && { onlineSince: publishedAt }),
    });
  }
}
