import { type Mailer, probeMailer } from "@softistx/mail";

export const usage = "usage: bun run mail:probe <to>";

export type ProbeOutcome = { line: string; exitCode: 0 | 1 };

// Sends one fixed test message through the mailer the API really uses and
// words the answer: `ok`, `refused` or `failed`, with a reason. probeMailer
// drops the transport's message and cause, so only its code, a delay and the
// message id can be printed: never a key, an address or a URL.
export async function runMailProbe(
  mailer: Mailer,
  to: string,
  from?: string,
): Promise<ProbeOutcome> {
  const result = await probeMailer(
    mailer,
    from === undefined ? { to } : { to, from },
  );
  if (result.ok) {
    const id = result.messageId === null ? "" : ` (id ${result.messageId})`;
    return { line: `ok${id}`, exitCode: 0 };
  }
  if (result.kind === "refused") {
    return { line: `refused: ${result.code}`, exitCode: 1 };
  }
  const retry =
    result.retryAfterMs === null
      ? ""
      : `, retry after ${result.retryAfterMs} ms`;
  return { line: `failed: ${result.code}${retry}`, exitCode: 1 };
}
