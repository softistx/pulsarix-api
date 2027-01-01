import type { GlobalFieldChangedFor } from "../fields/public";
import { lockForms } from "./forms.lock";
import type { FormsMongo } from "./forms.registry";
import { queueTranslation } from "./forms.translation-queue";
import { writeDraft } from "./forms.translation-records";
import type { FormDocument } from "./models";
import { refreshedLinks } from "./rules";

// A global field changed: the drafts linking it take the change, in the same
// transaction and holding the forms lock, without moving their version, so that
// an author's save goes on. Published versions are never touched.
export const refreshingForms: GlobalFieldChangedFor =
  (organisationId) => async (db, field) => {
    const tx: FormsMongo = db;
    await lockForms(tx);
    const forms = await tx.db.forms.findMany({
      filter: { "draft.groups.fields.customFieldId": field.id },
    });
    const sources = new Map([[field.id, field]]);
    const written: FormDocument[] = [];
    for (const form of forms) {
      const draft = refreshedLinks(form.draft, sources, form.mainLanguage);
      written.push(await writeDraft(tx, form, draft, [], {}, true));
    }
    return () => {
      for (const form of written) queueTranslation(organisationId, form);
    };
  };
