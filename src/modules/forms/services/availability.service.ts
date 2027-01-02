import { formNotPublished } from "../forms.errors";
import { writingForms } from "../forms.lock";
import { writableForm } from "../forms.reads";
import type { FormsMongo } from "../forms.registry";
import type { FormDocument } from "../models";

// Taking a published form offline and back: its links, tabs, mappings, public
// links, key lists and version stay. Repeating a call changes nothing.
export class AvailabilityService {
  constructor(private readonly mongo: FormsMongo) {}

  takeOffline(id: string): Promise<FormDocument> {
    return writingForms(this.mongo, async (tx) => {
      const form = await writableForm(tx, id);
      if (!form.publishedVersionId) throw formNotPublished();
      if (form.offlineAt) return form;
      return tx.db.forms.update(form._id, {
        offlineAt: new Date(),
        onlineSince: null,
      });
    });
  }

  putOnline(id: string): Promise<FormDocument> {
    return writingForms(this.mongo, async (tx) => {
      const form = await writableForm(tx, id);
      if (!form.publishedVersionId) throw formNotPublished();
      if (!form.offlineAt) return form;
      return tx.db.forms.update(form._id, {
        offlineAt: null,
        onlineSince: new Date(),
      });
    });
  }
}
