import { MailRefused } from "@softistx/mail";
import { logTransportCode } from "./bumail";

// Runs a queued send whose refusal is final: a `MailRefused` (an address the
// transport will not take, a refusal by the server) fails again unchanged, so
// the job ends instead of spending its retries. Anything else is thrown, for
// the queue to try again. Only the transport's code is logged.
export async function unlessRefused(
  send: () => Promise<unknown>,
  log: (message: string) => void,
  what: string,
): Promise<void> {
  try {
    await send();
  } catch (error) {
    logTransportCode(log, what, error);
    if (!(error instanceof MailRefused)) throw error;
  }
}
