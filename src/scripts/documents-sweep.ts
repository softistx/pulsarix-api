import {
  orphanReport,
  parseSweepFlags,
  recordsByOrganisation,
} from "../core/shared/orphan-sweep-cli";

// Reports the document files of the bucket that no record holds, in any
// organisation, and removes them with --apply only. Without it nothing is
// deleted.
//
//   bun dist/scripts/documents-sweep.js [--apply]

export const usage = "usage: bun dist/scripts/documents-sweep.js [--apply]";

async function main() {
  const { apply } = parseSweepFlags(Bun.argv.slice(2), usage);
  // Imported here: the config modules open their connections on import.
  const { closeDatabases, tenancy } = await import("../config/db");
  const { serverMedia } = await import("../config/media");
  const { documentHolderKeys, findDocumentOrphans, removeDocumentOrphans } =
    await import("../modules/documents/public");
  try {
    if (!serverMedia) {
      throw new Error("no file store: set S3_BUCKET and its keys");
    }
    const held = () => recordsByOrganisation(tenancy, documentHolderKeys);
    const sweep = await findDocumentOrphans(serverMedia.bucket, held);
    for (const line of orphanReport(sweep, "document")) console.log(line);
    if (!apply) {
      console.log("dry run: nothing removed (--apply removes the orphans)");
      return;
    }
    const { removed, failed, kept } = await removeDocumentOrphans(
      serverMedia.bucket,
      sweep.orphans,
      held,
    );
    console.log(`removed ${removed} objects, ${kept} held meanwhile`);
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
