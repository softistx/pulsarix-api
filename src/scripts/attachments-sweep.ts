import { parseArgs } from "node:util";
import type { Sweep } from "../modules/attachments/public";

// Reports the attachment objects of the bucket that no record names, in any
// organisation, and removes them with --apply only. Without it nothing is
// deleted.
//
//   bun dist/scripts/attachments-sweep.js [--apply]

export const usage = "usage: bun dist/scripts/attachments-sweep.js [--apply]";

export function parseSweepArgs(argv: string[]) {
  try {
    const { values } = parseArgs({
      args: argv,
      options: { apply: { type: "boolean", default: false } },
      strict: true,
    });
    return { apply: values.apply === true };
  } catch (error) {
    throw new Error(`${(error as Error).message}\n${usage}`);
  }
}

const totalOf = (objects: Sweep["orphans"]) =>
  `${objects.length} objects, ${objects.reduce((n, { bytes }) => n + bytes, 0)} bytes`;

export function sweepReport(sweep: Sweep): string[] {
  return [
    `orphans: ${totalOf(sweep.orphans)}`,
    ...sweep.orphans.map(({ key }) => `  ${key}`),
    `unknown or suspended organisations (never removed): ${totalOf(sweep.strangers)}`,
    ...sweep.strangers.map(({ key }) => `  ${key}`),
    `younger than 24 h (skipped): ${sweep.young} objects`,
    `not attachment keys (never removed): ${sweep.unknown} objects`,
  ];
}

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
    // Every organisation, soft-deleted ones included: their records remain.
    // One that cannot be read fails the run, before anything is removed.
    // A suspended organisation is read-only: left out, so its objects count
    // as a stranger's and are never removed.
    const records = async () =>
      new Map(
        (
          await tenancy.eachTenant(
            async (tenant, mongo) =>
              tenant.suspendedAt
                ? null
                : ([
                    tenant._id.toHexString(),
                    await mongo.db.attachments.findMany({}),
                  ] as const),
            { withDeleted: true },
          )
        ).filter((entry) => entry !== null),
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
