import type { AnyDb } from "../../config/db";

// A module's handle is the organisation's (or its transaction) typed down to the
// module's manifest. This types it back to the whole, for what a module calls
// into a module that depends on it, whose collections the caller's type lacks.
// Apart from config/db.ts, which imports the registry: a module's import of it
// would make a cycle.
export function wholeDb(handle: {
  readonly db: object;
  readonly transaction: (...args: never) => unknown;
}): AnyDb {
  return handle as AnyDb;
}
