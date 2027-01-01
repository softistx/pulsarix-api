import type { MediaBucket } from "@softistx/alxia-media";
import { ObjectId } from "mongodb";
import type { CoreMongo } from "../../config/db";
import { logoNotFound, logoUnavailable } from "./organisations.errors";
import { logoTypes } from "./organisations.kinds";
import type { OrganisationDocument } from "./organisations.model";
import { logoPlace } from "./organisations.store";

// What a client's page shows of the organisation speaking to it, and its logo.
// Whoever calls these has already opened the page by its own secret: nothing
// here takes an id or a key from the caller.

export interface PublicOrganisationView {
  name: string;
  iconName: string | null;
  hasLogo: boolean;
}

export const publicOrganisationOf = (
  organisation: Pick<OrganisationDocument, "name" | "iconName" | "logoKey">,
): PublicOrganisationView => ({
  name: organisation.name,
  iconName: organisation.iconName ?? null,
  hasLogo: !!organisation.logoKey,
});

export interface PublicLogo {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
}

// The bytes of the organisation's logo: 404
// `organisations.errors.logo-not-found` when it has none, 503
// `organisations.errors.logo-unavailable` without a file store or when it fails.
export async function readPublicLogo(
  core: Pick<CoreMongo, "db">,
  bucket: MediaBucket | undefined,
  organisationId: string,
): Promise<PublicLogo> {
  const organisation = await core.db.organisations.findById(
    new ObjectId(organisationId),
  );
  if (!organisation?.logoKey) throw logoNotFound();
  if (!bucket) throw logoUnavailable();
  let found: PublicLogo | null = null;
  try {
    const key = logoPlace(organisationId, organisation.logoKey);
    const opened = await bucket.open({ key });
    if (opened) {
      found = {
        bytes: await new Response(opened.stream).bytes(),
        contentType: opened.contentType ?? "",
      };
    }
  } catch (error) {
    console.warn("logo store unavailable", error);
    throw logoUnavailable();
  }
  const types: readonly string[] = logoTypes;
  if (!found || !types.includes(found.contentType)) throw logoNotFound();
  return found;
}
