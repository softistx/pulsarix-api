import { exhausted } from "../../core/shared/errors";
import { ensureLock, raiseLock } from "../../core/shared/lock-documents";
import { retryWriteConflicts } from "../../core/shared/locked";
import type { GlossaryMongo } from "./glossary.mongo";

// One lock: the organisation has its own database, so its glossary is alone.
const LOCK = "terms";

// `work` in a transaction holding the glossary's lock.
export async function writingGlossary<T>(
  mongo: GlossaryMongo,
  work: (tx: GlossaryMongo) => Promise<T>,
) {
  await ensureLock(mongo.db.glossaryLocks.raw, LOCK);
  return retryWriteConflicts(
    () =>
      mongo.transaction(async (tx) => {
        const locks = tx.db.glossaryLocks;
        await raiseLock(locks.raw, LOCK, locks.session);
        return work(tx as GlossaryMongo);
      }),
    exhausted,
  );
}
