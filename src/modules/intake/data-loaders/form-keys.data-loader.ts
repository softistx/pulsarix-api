import DataLoader from "dataloader";
import type { ObjectId } from "mongodb";
import { grouped, idOrInvalid } from "../../../core/shared/ids";
import type { WidgetKeyDocument } from "../models";
import type { KeysCore } from "../services/keys.service";

// Where the viewer reads the keys: the core database, the organisation named.
export interface KeysReading {
  core: KeysCore;
  organisationId: ObjectId;
}

// The keys showing each form, revoked ones left out; null for a viewer who may
// not read keys. One read per batch.
export const formKeysLoader = (reading: () => Promise<KeysReading | null>) =>
  new DataLoader<string, WidgetKeyDocument[] | null>(async (formIds) => {
    const allowed = await reading();
    if (!allowed) return formIds.map(() => null);
    const keys = await allowed.core.db.widgetKeys.findMany({
      filter: {
        organisationId: allowed.organisationId,
        formId: { $in: formIds.map((id) => idOrInvalid(id, "formId")) },
        revokedAt: null,
      },
      sort: { _id: 1 },
    });
    return grouped(formIds, keys, (key) => key.formId?.toHexString() ?? "");
  });
