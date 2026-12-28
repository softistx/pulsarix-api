import { type MediaBucket, mediaPlace } from "@softistx/alxia-media";
import type { BoundBucket } from "@softistx/s3";
import { logoUnavailable } from "./organisations.errors";
import { LOGO_KIND } from "./organisations.kinds";

// An organisation's logo in the private bucket, under the organisation's
// folder: `organisations/<id>/logos/<key>`.
export const logoFolder = (organisationId: string) =>
  `organisations/${organisationId}`;
export const logoPlace = (organisationId: string, key: string) =>
  mediaPlace(LOGO_KIND, logoFolder(organisationId))(key);

// What the service asks of the file store.
export interface LogoStore {
  // Whether this organisation's folder holds a logo of that key. 503
  // `organisations.errors.logo-unavailable` when the store cannot answer.
  exists(organisationId: string, key: string): Promise<boolean>;
  // Never throws: a missed object is only an orphan.
  remove(organisationId: string, key: string): Promise<void>;
}

export type LogoBucket = MediaBucket &
  Pick<BoundBucket<{ key: string }>, "exists">;

// Over the app's bucket, or none when S3 is not configured.
export function logoStoreOver(bucket: LogoBucket | undefined): LogoStore {
  return {
    async exists(organisationId, key) {
      if (!bucket) throw logoUnavailable();
      try {
        return await bucket.exists({ key: logoPlace(organisationId, key) });
      } catch (error) {
        console.warn("logo store unavailable", error);
        throw logoUnavailable();
      }
    },
    async remove(organisationId, key) {
      await bucket
        ?.delete({ key: logoPlace(organisationId, key) })
        .catch(() => undefined);
    },
  };
}
