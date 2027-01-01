import { invalid } from "../../../core/shared/errors";
import {
  checkedGlobalField,
  insertGlobalFieldIn,
  writingGlobal,
} from "../../fields/public";
import { lockForms } from "../forms.lock";
import { writableForm } from "../forms.reads";
import type { FormsMongo } from "../forms.registry";
import { writeDraft } from "../forms.translation-records";
import type { FormDocument } from "../models";
import { globalFieldOf, linkedAs } from "../rules";

// A question becoming a global field of the organisation.
export class LinkedFieldsService {
  constructor(private readonly mongo: FormsMongo) {}

  // One transaction: the field is created from the question, which is linked to
  // it. The fields lock is taken before the forms lock.
  saveAsGlobalField(
    id: string,
    version: number,
    questionId: string,
    name: string,
  ): Promise<FormDocument> {
    return writingGlobal(this.mongo, async (tx) => {
      await lockForms(tx);
      const form = await writableForm(tx, id, version);
      const field = form.draft.groups
        .flatMap((group) => group.fields)
        .find((one) => one.id === questionId);
      const { kind } = field ?? {};
      const at = `fields.${questionId}`;
      if (field?.source !== "custom" || !kind || field.customFieldId) {
        throw invalid([{ path: at, code: "validation.errors.invalid" }]);
      }
      const input = globalFieldOf({ ...field, kind }, name);
      const row = checkedGlobalField(input, (path) => `${at}.${path}`);
      const source = await insertGlobalFieldIn(tx, row);
      const { draft, mainLanguage } = form;
      const linked = linkedAs(draft, questionId, source, mainLanguage);
      return writeDraft(tx, form, linked);
    });
  }
}
