import {
  MailError,
  type Mailer,
  type MailRetryOptions,
  withRetry,
} from "@softistx/mail";

// What bumail answered, as its error code (`SEND_RATE_LIMITED`,
// `UNAUTHENTICATED`, ...): the `cause` of an error `@softistx/mail-bumail`
// throws holds it. Only the code is ever logged: the detail may quote an
// address, and nothing here ever sees the key.
export function bumailCodeOf(error: unknown): string | undefined {
  if (!(error instanceof MailError)) return undefined;
  const cause: unknown = error.cause;
  if (typeof cause === "object" && cause !== null && "code" in cause) {
    const code = (cause as { code: unknown }).code;
    if (typeof code === "string") return code;
  }
  return undefined;
}

// The bumail mailer the server sends with: a `MailFailure` (outage, timeout,
// rate limit with its `retryAfterMs`) is retried with backoff, every logical
// mail carrying one `idempotencyKey` for all its tries (bumail never sends it
// twice, so a retry after a timeout cannot deliver a code twice); a
// `MailRefused` (a rejected key included, since mail-bumail 1.1) is final.
export function reliableBumailMailer(
  mailer: Mailer,
  retry?: MailRetryOptions,
): Mailer {
  return withRetry(mailer, retry);
}

// The sender domain the probe uses: bumail refuses it for any key.
export const PROBE_DOMAIN = "invalid.example";

// The codes mail-bumail 1.1.0 counts as a rejected key (its `keyRejected`).
const KEY_REJECTED = new Set([
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "SEND_SCOPE_REQUIRED",
]);

// The HTTP status carried by the error's `cause`, when it has one.
function bumailStatusOf(error: unknown): number | undefined {
  if (!(error instanceof MailError)) return undefined;
  const cause: unknown = error.cause;
  if (typeof cause === "object" && cause !== null && "status" in cause) {
    const status = (cause as { status: unknown }).status;
    if (typeof status === "number") return status;
  }
  return undefined;
}

export type KeyProbe = {
  state: "valid" | "rejected" | "unreachable";
  // What bumail answered (its code, or `HTTP 401`): never the key.
  code?: string;
};

// A send that sends nothing: from a domain the key may not use. A valid key is
// answered `SEND_DOMAIN_FORBIDDEN`; a revoked or wrong one `UNAUTHENTICATED`
// (also `FORBIDDEN`, `SEND_SCOPE_REQUIRED` or a bare 401: `rejected`).
// Anything else (an outage, a timeout) proves nothing: `unreachable`.
export async function probeBumailKey(mailer: Mailer): Promise<KeyProbe> {
  try {
    await mailer.send({
      from: `probe@${PROBE_DOMAIN}`,
      to: `probe@${PROBE_DOMAIN}`,
      subject: "probe",
      text: "probe",
      html: "<p>probe</p>",
    });
    return { state: "valid" };
  } catch (error) {
    const code = bumailCodeOf(error);
    if (code !== undefined && KEY_REJECTED.has(code)) {
      return { state: "rejected", code };
    }
    if (bumailStatusOf(error) === 401) {
      return { state: "rejected", code: "HTTP 401" };
    }
    if (code === "SEND_DOMAIN_FORBIDDEN") return { state: "valid" };
    return code === undefined
      ? { state: "unreachable" }
      : { state: "unreachable", code };
  }
}
