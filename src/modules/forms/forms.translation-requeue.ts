import type { AppTenancy } from "../../config/db";
import { queueTranslation } from "./forms.translation-queue";

// The translations a suspension skipped (the worker drops their jobs): every
// form still offered is queued again, and only what is missing is translated.
export async function requeueTranslations(
  tenancy: AppTenancy,
  organisationId: string,
) {
  const mongo = await tenancy.databaseOf(organisationId);
  const forms = await mongo.db.forms.findMany({
    filter: { archivedAt: null },
  });
  for (const form of forms) queueTranslation(organisationId, form);
}
