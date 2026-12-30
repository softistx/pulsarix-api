import type { OrganisationMongo } from "../../config/db";

// What modules register into the organisations, which never import them.

// Whether something already holds a price in the organisation's currency, which
// then cannot change. Time tracking registers it.
export type CurrencyLock = (mongo: OrganisationMongo) => Promise<boolean>;

let lock: CurrencyLock | null = null;

// Registers the lock; the returned function removes it.
export function registerCurrencyLock(of: CurrencyLock): () => void {
  lock = of;
  return () => {
    if (lock === of) lock = null;
  };
}

export async function currencyLocked(mongo: OrganisationMongo) {
  return lock ? lock(mongo) : false;
}
