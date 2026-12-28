import { StoreFailure } from "@softistx/janus";
import { isBucketUnavailable } from "@softistx/s3";
import { GraphQLError } from "graphql";
import { unavailable as sessionsUnavailable } from "./errors";

const refusalStatuses = [
  400, 401, 403, 404, 409, 413, 415, 422, 429, 503,
] as const;
type RefusalStatus = (typeof refusalStatuses)[number];
const isRefusalStatus = (status: unknown): status is RefusalStatus =>
  refusalStatuses.includes(status as RefusalStatus);

// A refusal of a file route as the JSON the GraphQL errors have, so a client
// reads a REST refusal and a GraphQL one alike. `bucketDown` is the caller's
// own refusal for a bucket that cannot be used (no answer in time, a refused
// connection or credential, no such bucket): later, not 500. Null for an error
// that is not a refusal of the app (it reaches the route boundary).
export function refusalOf(
  error: unknown,
  bucketDown: () => GraphQLError,
): { status: RefusalStatus; body: { errors: unknown[] } } | null {
  if (error instanceof GraphQLError) {
    const status = (error.extensions["http"] as { status?: number } | undefined)
      ?.status;
    return isRefusalStatus(status)
      ? { status, body: { errors: [error.toJSON()] } }
      : null;
  }
  // janus's store could not answer: 503, as for /graphql.
  if (error instanceof StoreFailure) {
    return refusalOf(sessionsUnavailable(), bucketDown);
  }
  if (isBucketUnavailable(error)) return refusalOf(bucketDown(), bucketDown);
  return null;
}
