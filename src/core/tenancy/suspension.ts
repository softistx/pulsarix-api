import { ObjectId } from "mongodb";
import type { CoreMongo } from "../../config/db";
import { fail } from "../shared/errors";

// A suspended organisation (`suspendedAt` set by the operators' console) is
// read-only: every write path refuses or skips through this file.
type Suspendable = { suspendedAt?: Date | null | undefined };

const refused = () =>
  fail("tenancy.errors.organization-suspended", { status: 403 });

export function assertNotSuspended(organisation: Suspendable) {
  if (organisation.suspendedAt) {
    throw refused();
  }
}

// Read from the registry each time: for the paths that resolve no scope (the
// public surface, the background jobs).
export async function organisationSuspended(
  core: Pick<CoreMongo, "db">,
  organisationId: string,
): Promise<boolean> {
  const found = await core.db.organisations.findById(
    new ObjectId(organisationId),
  );
  return Boolean(found?.suspendedAt);
}

export async function assertOrganisationWritable(
  core: Pick<CoreMongo, "db">,
  organisationId: string,
) {
  if (await organisationSuspended(core, organisationId)) throw refused();
}
