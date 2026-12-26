import { writingForms } from "../forms.lock";
import { writableForm } from "../forms.reads";
import type { FormsMongo } from "../forms.registry";
import { entriesOf, keepEntries } from "../forms.translation-records";
import {
  type TranslationFailed,
  type TranslationResult,
  withResults,
} from "../rules";

export interface TranslationBatch {
  formId: string;
  results: TranslationResult[];
  failures?: TranslationFailed[];
}

// Where a translator's answers land. It holds the forms lock, as a draft save
// does, so neither misses the other; it never writes the form.
export class TranslationStoreService {
  constructor(private readonly mongo: FormsMongo) {}

  // 404 for a form that is gone, 409 for an archived one.
  store({ formId, results, failures }: TranslationBatch) {
    return writingForms(this.mongo, async (tx) => {
      const form = await writableForm(tx, formId);
      const { entries, count } = withResults(
        form,
        await entriesOf(tx, form._id),
        results,
        failures,
      );
      await keepEntries(tx, form._id, entries);
      return count;
    });
  }
}
