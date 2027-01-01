import { GraphQLError } from "graphql";
import { clientHeader } from "../../http/csrf";
import { fail } from "./errors";

// What the answers of the public routes share (the intake's and the
// documents' signing).

// Nothing is cached, sniffed, indexed or leaked through a referrer.
export const secure = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex",
} as const;

export type Status =
  | 200
  | 204
  | 400
  | 401
  | 403
  | 404
  | 405
  | 409
  | 410
  | 413
  | 415
  | 429
  | 500
  | 503;
const statuses: readonly number[] = [
  400, 401, 403, 404, 405, 409, 410, 413, 415, 429, 500, 503,
];
export const asStatus = (value: unknown): Status =>
  typeof value === "number" && statuses.includes(value)
    ? (value as Status)
    : 400;

// A GraphQL error as a public route answers it: ours (a coded refusal) and
// the validation of a document's variables as they are; anything else (a bug,
// a database failure) is masked, its detail kept in the log under `message`.
export function answerOf(
  error: GraphQLError,
  log: (message: string, error: unknown) => void,
  message = "public request failed",
): { body: unknown; status: Status } {
  const original = error.originalError;
  if (original && !(original instanceof GraphQLError)) {
    log(message, original);
    return {
      body: {
        message: "Internal error",
        extensions: { code: "internal-error", http: { status: 500 } },
      },
      status: 500,
    };
  }
  return {
    body: error.toJSON(),
    status: asStatus(
      (error.extensions["http"] as { status?: number } | undefined)?.status,
    ),
  };
}

// What a UI-server-only read route (a file, a logo) answers when it refuses:
// the coded error with `retry-after` when throttled, a masked 500 for a bug.
export function refusedRead(
  caught: unknown,
  log: (message: string, error: unknown) => void,
  message: string,
): Response {
  const error =
    caught instanceof GraphQLError
      ? caught
      : new GraphQLError("Internal error", { originalError: caught as Error });
  const { body, status } = answerOf(error, log, message);
  const retry = error.extensions["retryAfter"] as number | undefined;
  return respond(
    status,
    { errors: [body] },
    {
      headers: {
        ...secure,
        ...(retry !== undefined && { "retry-after": String(retry) }),
      },
    },
  );
}

// A JSON answer, built as a plain `Response` (what an alxia `all` route ends
// with): no body for `undefined`, the content type for anything else.
export function respond(
  status: number,
  body?: unknown,
  init: { headers?: Record<string, string> } = {},
): Response {
  const headers: Record<string, string> = { ...init.headers };
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers,
  });
}

// A request for the UI server only: a browser always sends an `Origin`
// (refused with `refused`), and the client header must be there.
export function guardUiServer(request: Request, refused: () => GraphQLError) {
  if (request.headers.get("origin") !== null) throw refused();
  if (!request.headers.get(clientHeader)?.trim()) {
    throw fail("auth.errors.client-header-required", {
      params: { header: clientHeader },
      status: 403,
    });
  }
}
