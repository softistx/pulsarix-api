import { parseArgs } from "node:util";
import type { ObjectId } from "mongodb";
import type { Sweep } from "./orphan-sweep";

// What the sweep scripts share: their one flag, their report and the read of
// every organisation's records.

export function parseSweepFlags(argv: string[], usage: string) {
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

export function orphanReport(sweep: Sweep, kind: string): string[] {
  return [
    `orphans: ${totalOf(sweep.orphans)}`,
    ...sweep.orphans.map(({ key }) => `  ${key}`),
    `unknown or suspended organisations (never removed): ${totalOf(sweep.strangers)}`,
    ...sweep.strangers.map(({ key }) => `  ${key}`),
    `younger than 24 h (skipped): ${sweep.young} objects`,
    `not ${kind} keys (never removed): ${sweep.unknown} objects`,
  ];
}

interface Organisations<M> {
  eachTenant<T>(
    run: (
      tenant: { _id: ObjectId; suspendedAt?: Date | null | undefined },
      mongo: M,
    ) => Promise<T>,
    options: { withDeleted: true },
  ): Promise<T[]>;
}

// Every organisation, soft-deleted ones included: their records remain. One
// that cannot be read fails the run, before anything is removed. A suspended
// organisation is read-only: left out, so its objects count as a stranger's
// and are never removed.
export async function recordsByOrganisation<M, R>(
  tenancy: Organisations<M>,
  read: (mongo: M) => Promise<R>,
): Promise<Map<string, R>> {
  const entries = await tenancy.eachTenant(
    async (tenant, mongo) =>
      tenant.suspendedAt
        ? null
        : ([tenant._id.toHexString(), await read(mongo)] as const),
    { withDeleted: true },
  );
  return new Map(entries.filter((entry) => entry !== null));
}
