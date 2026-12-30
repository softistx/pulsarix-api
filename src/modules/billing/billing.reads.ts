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
  // One after the other: this runs in the entry's transaction, and the driver
  // does not support parallel operations there.
  const settings = await mongo.db.billingSettings.findById("main");
  const project = await mongo.db.projectBilling.findFirst({
    projectId: entry.projectId,
  });
  const rate = resolveRate(
    entry.accountId,
    project ?? null,
    settings?.defaultHourlyRate ?? null,
  );
  return { rate, rateCurrency: rate === null ? null : currency };
}
