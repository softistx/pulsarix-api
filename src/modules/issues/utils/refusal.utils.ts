import { GraphQLError } from "graphql";
import { invalid } from "../../../core/shared/errors";
import type { ErrorCode } from "../../../i18n/codes";

// A refusal of one entry of a list, as `invalid-input` naming the entry's
// `path`. Without a path, or for what is no refusal, the error stays as it is.
export function refusedAt(error: unknown, path: string | undefined): unknown {
  const code = error instanceof GraphQLError ? error.extensions["code"] : null;
  if (path === undefined || typeof code !== "string") return error;
  return invalid([{ path, code: code as ErrorCode }]);
}
