import {
  MailError,
  type Mailer,
  type MailRetryOptions,
  withRetry,
} from "@softistx/mail";

// What the transport answered, as a short non-secret code (bumail's
// `SEND_RATE_LIMITED`, `UNAUTHENTICATED`, ..., `HTTP_503`, `ETIMEDOUT`): every
// error `@softistx/mail-bumail` throws carries it (mail 1.8). Only the code is
// ever logged: the message may quote an address, and nothing here sees the key.
export function transportCodeOf(error: unknown): string | undefined {
  return error instanceof MailError ? error.transportCode : undefined;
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

// Logs a failed send as its transport code only (no message, no address, no
// secret); nothing when the error carries none.
export function logTransportCode(
  log: (message: string) => void,
  what: string,
  error: unknown,
): void {
  const code = transportCodeOf(error);
  if (code) log(`${what} (${code})`);
}
