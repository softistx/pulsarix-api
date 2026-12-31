import { realtime } from "../../config/redis";
import { enqueueOrRetry } from "../../core/shared/enqueue";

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
