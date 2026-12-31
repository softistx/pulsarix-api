import { realtime } from "../../config/redis";
import { enqueueOrRetry } from "../../core/shared/enqueue";
import type { CopyRecipient } from "./models";

// One e-mail a sending waits for. It names no address and no token: the job
// reads the sending and makes the link when it runs.
export interface MailJob {
  organisationId: string;
  sendingId: string;
  mail: number;
}

export type MailDispatch = (job: MailJob) => Promise<void>;

// Queues the e-mail. A queue that cannot take it (no Redis, an outage) loses
// nothing: the sweep queues every sending that still waits for its e-mail.
export const queueSignerMail: MailDispatch = async (job) => {
  const queue = realtime.queues?.documentSignerMail;
  if (!queue) return;
  try {
    await enqueueOrRetry(queue, job, `${job.sendingId}-${job.mail}`);
  } catch (error) {
    console.warn("document signer mail not queued", error);
  }
};

// One recipient's copy of a signed file, so that one failing never mails the
// other twice.
export interface CopyJob {
  organisationId: string;
  sendingId: string;
  to: CopyRecipient;
}

export type CopyDispatch = (job: CopyJob) => Promise<void>;

// As above: the sweep queues every copy a signed sending still waits for.
export const queueSignedCopy: CopyDispatch = async (job) => {
  const queue = realtime.queues?.documentSignedCopy;
  if (!queue) return;
  try {
    await enqueueOrRetry(queue, job, `${job.sendingId}-${job.to}`);
  } catch (error) {
    console.warn("signed document copy not queued", error);
  }
};
