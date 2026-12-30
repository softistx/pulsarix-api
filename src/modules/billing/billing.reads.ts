import type { ObjectId } from "mongodb";
import { resolveRate } from "./rules";
import type { BillingMongo } from "./services/settings.service";

// The rate an entry is written with, frozen on it: none while billing is off
// (`currency` null) or when nothing sets one.
export async function priceOf(
  mongo: { db: Pick<BillingMongo["db"], "billingSettings" | "projectBilling"> },
  entry: { accountId: string; projectId: ObjectId },
  currency: string | null,
) {
  if (!currency) return { rate: null, rateCurrency: null };
  const [settings, project] = await Promise.all([
    mongo.db.billingSettings.findById("main"),
    mongo.db.projectBilling.findFirst({ projectId: entry.projectId }),
  ]);
  const rate = resolveRate(
    entry.accountId,
    project ?? null,
    settings?.defaultHourlyRate ?? null,
  );
  return { rate, rateCurrency: rate === null ? null : currency };
}
