import {
  orphanReport,
  parseSweepFlags,
  recordsByOrganisation,
} from "../core/shared/orphan-sweep-cli";
import type { Sweep } from "../modules/attachments/public";

// Reports the attachment objects of the bucket that no record names, in any
// organisation, and removes them with --apply only. Without it nothing is
// deleted.
//
//   bun dist/scripts/attachments-sweep.js [--apply]

export const usage = "usage: bun dist/scripts/attachments-sweep.js [--apply]";

export const parseSweepArgs = (argv: string[]) => parseSweepFlags(argv, usage);

export const sweepReport = (sweep: Sweep) => orphanReport(sweep, "attachment");

async function main() {
  const { apply } = parseSweepArgs(Bun.argv.slice(2));
  // Imported here: the config modules open their connections on import.
  const { closeDatabases, tenancy } = await import("../config/db");
  const { serverMedia } = await import("../config/media");
  const { findOrphans, removeOrphans } = await import(
    "../modules/attachments/public"
  );
  try {
    if (!serverMedia) {
      throw new Error("no file store: set S3_BUCKET and its keys");
    }
    const records = () =>
      recordsByOrganisation(tenancy, (mongo) =>
        mongo.db.attachments.findMany({}),
      );
    const sweep = await findOrphans(serverMedia.bucket, records);
    for (const line of sweepReport(sweep)) console.log(line);
    if (!apply) {
      console.log("dry run: nothing removed (--apply removes the orphans)");
      return;
    }
    const { removed, failed } = await removeOrphans(
      serverMedia.bucket,
      sweep.orphans,
    );
    console.log(`removed ${removed} objects`);
    if (failed > 0) throw new Error(`${failed} objects could not be removed`);
  } finally {
    await closeDatabases();
  }
}

if (import.meta.main) {
  main().then(
    () => process.exit(0),
    (error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    },
  );
}
