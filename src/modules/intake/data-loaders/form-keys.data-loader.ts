import DataLoader from "dataloader";
import type { ObjectId } from "mongodb";
import { grouped, idOrInvalid } from "../../../core/shared/ids";
import type { FormsMongo } from "../../forms/public";
import type { WidgetKeyDocument } from "../models";
import type { KeysCore } from "../services/keys.service";

// Where the viewer reads the keys (the core database, the organisation named)
// and the forms they list.
export interface KeysReading {
  core: KeysCore;
  mongo: FormsMongo;
  organisationId: ObjectId;
}

// The keys listing each form, revoked ones left out; null for a viewer who may
// not read keys. One read per batch.
export const formKeysLoader = (reading: () => Promise<KeysReading | null>) =>
  new DataLoader<string, WidgetKeyDocument[] | null>(async (formIds) => {
    const allowed = await reading();
    if (!allowed) return formIds.map(() => null);
    const keys = await allowed.core.db.widgetKeys.findMany({
      filter: {
        organisationId: allowed.organisationId,
        formIds: { $in: formIds.map((id) => idOrInvalid(id, "formId")) },
        kind: { $ne: "link" },
        revokedAt: null,
      },
      sort: { _id: 1 },
    });
    const listings = keys.flatMap((key) =>
      (key.formIds ?? []).map((formId) => ({ formId: String(formId), key })),
    );
    return grouped(formIds, listings, (listing) => listing.formId).map(
      (found) => found.map((listing) => listing.key),
    );
  });
