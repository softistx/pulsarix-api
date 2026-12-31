import type { ObjectId } from "mongodb";
import { type AppTenancy, coreMongo } from "../../config/db";
import { env } from "../../config/env";
import { mailer } from "../../config/mail";
import { realtime } from "../../config/redis";
import { unavailable } from "../../core/shared/errors";
import { consumeOrRefuse } from "../../core/shared/throttle";
import { unlessRefused } from "../../mail/refusal";
import { queueSignerMail } from "./documents.dispatch";
import type { SigningLimits } from "./documents.limits";
import { SigningService, sendSigningMail, sweepSendings } from "./services";

const clock = () => new Date();

// The signer's side as the server runs it. Without the limit (no Redis)
// nothing is answered.
export const serverSigning = (
  tenancy: Pick<AppTenancy, "databaseOf">,
  limits: Partial<SigningLimits> | undefined,
) =>
  new SigningService({
    core: coreMongo,
    tenancy,
    clock,
    count: async (ip) => {
      if (!limits?.signingIp) throw unavailable();
      await consumeOrRefuse(limits.signingIp, { ip }, "signing address");
    },
  });

// Starts the worker that mails the signers (the server calls it once).
// Without Redis there is no queue and no e-mail: only in development.
export function startSignerMailWorker(
  tenancy: Pick<AppTenancy, "databaseOf">,
  log = console.warn,
) {
  const queue = realtime.queues?.documentSignerMail;
  if (!queue) {
    log("no REDIS_URL: the signers' e-mails are not sent");
    return null;
  }
  const deps = {
    organisation: async (id: ObjectId) =>
      (await coreMongo.db.organisations.findById(id)) ?? null,
    tenancy,
    mailer,
    from: { name: "pulsarix", address: env.MAIL_FROM },
    uiOrigin: env.UI_ORIGIN,
    clock,
  };
  const worker = queue.work(async ({ data }) => {
    await unlessRefused(
      () => sendSigningMail(deps, data),
      log,
      "signer mail failed",
    );
  });
  worker.on("error", (error) => log("signer mail worker", error));
  return worker;
}

// Starts the worker of the expiry and reminder sweep (the server calls it
// once).
export function startSendingSweepWorker(
  tenancy: Pick<AppTenancy, "eachTenant">,
  log = console.warn,
) {
  const queue = realtime.queues?.documentSendingSweep;
  if (!queue) {
    log("no REDIS_URL: the signing documents are not swept");
    return null;
  }
  const worker = queue.work(async () => {
    await sweepSendings({ tenancy, dispatch: queueSignerMail }, clock());
  });
  worker.on("error", (error) => log("document sending sweep worker", error));
  return worker;
}
