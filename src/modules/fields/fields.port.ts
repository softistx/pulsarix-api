import type { AnyDb } from "../../config/db";
import type { CustomFieldDocument } from "./fields.model";

// What fields asks of whoever keeps copies of its global fields: called in the
// transaction that changed one, it answers what to run once that commits.
export type GlobalFieldChanged = (
  tx: AnyDb,
  field: CustomFieldDocument,
) => Promise<() => void>;

export type GlobalFieldChangedFor = (
  organisationId: string,
) => GlobalFieldChanged;
