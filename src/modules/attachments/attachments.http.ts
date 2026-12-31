import type { MediaBucket } from "@softistx/alxia-media";
import type { Access } from "../../core/access";
import { refusalOf } from "../../core/shared/refusal";
import type { ScopedRequestScope, Viewer } from "../../http/context";
import { unavailable } from "./attachments.errors";
import type { UploadLimits } from "./attachments.limits";
import type { Media } from "./attachments.store";

export interface MediaDeps {
  // The file store, or none when S3 is not configured (503).
  media: Media | undefined;
  // The role -> permission catalogue the guards read.
  access: Access;
  // The request's tenant scope, as /graphql's context builds it: resolved on
  // first use.
  scopeOf: (
    request: Request,
    viewer: Viewer | null,
  ) => () => Promise<ScopedRequestScope>;
}

// What the upload pipeline takes beside them: the per-account upload limit, or
// none without Redis. Never defaulted.
export type MediaUploads = UploadLimits["attachmentUpload"];

export interface PipelineDeps extends MediaDeps {
  uploads: MediaUploads | undefined;
}

// A refusal as the JSON the GraphQL errors have (core/shared/refusal), a bucket
// that cannot be used worded as the attachments'.
export const refusalBody = (error: unknown) => refusalOf(error, unavailable);

const dead = () => {
  throw unavailable();
};
// What the routes are built over when S3 is not configured: the guard refuses
// every request with a 503 before a route could touch it.
export const noBucket: MediaBucket = { open: dead, put: dead, delete: dead };
