import type { Db } from "mongodb";
import { migrations } from "../src/core/migrations";

/** The ids of the migration `id` and of every later one, in execution order. */
export const migrationsFrom = (id: string): string[] => {
  const ids = migrations.map((migration) => migration.id);
  const start = ids.indexOf(id);
  if (start === -1) throw new Error(`No migration "${id}" in the list`);
  return ids.slice(start);
};

/**
 * Makes `id` pending again, as on a database that predates it. The later
 * migrations are forgotten too: one cannot be pending before an applied one.
 */
export const forgetMigrationsFrom = (db: Db, id: string) =>
  db
    .collection("nxgt_migrations")
    .deleteMany({ _id: { $in: migrationsFrom(id) as never[] } });
