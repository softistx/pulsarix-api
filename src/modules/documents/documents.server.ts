import type { ObjectId } from "mongodb";
import { serverAuth } from "../../config/auth";
import { serverProfiles } from "../../config/clavix";
import { type AppTenancy, coreMongo } from "../../config/db";
import { env } from "../../config/env";
import { mailer } from "../../config/mail";
import { realtime } from "../../config/redis";
import type { Access, Role } from "../../core/access";
import { unavailable } from "../../core/shared/errors";
import { consumeOrRefuse } from "../../core/shared/throttle";
import { unlessRefused } from "../../mail/refusal";
import { queueSignedCopy, queueSignerMail } from "./documents.dispatch";
import type { SigningLimits } from "./documents.limits";
import { readFile } from "./documents.store";
import {
  type Recipient,
  SigningService,
  sendSignedCopy,
  sendSigningMail,
  sweepSendings,
} from "./services";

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
    dispatchCopy: queueSignedCopy,
    count: async (ip) => {
      if (!limits?.signingIp) throw unavailable();
      await consumeOrRefuse(limits.signingIp, { ip }, "signing address");
    },
  });

const mailDeps = (tenancy: Pick<AppTenancy, "databaseOf">) => ({
  organisation: async (id: ObjectId) =>
    (await coreMongo.db.organisations.findById(id)) ?? null,
  tenancy,
  mailer,
  from: { name: "pulsarix", address: env.MAIL_FROM },
  uiOrigin: env.UI_ORIGIN,
  clock,
});

// Who may still be sent a signed file: a member holding `organisation:manage`,
// their name read live from Clavix as notices read it.
export const serverManagers =
  (access: Pick<Access<Role>, "roleCan">) =>
  async (
    organisationId: string,
    accountId: string,
  ): Promise<Recipient | null> => {
    const auth = serverAuth();
    const role = await auth.membership.roleOf(organisationId, accountId);
    if (!role || !access.roleCan(role, "organisation:manage")) return null;
    const [account] = await auth.accounts.user.findMany([accountId]);
    if (!account?.email) return null;
    const live = await serverProfiles().profiles([accountId]);
    return {
      name: live.get(accountId)?.name || account.name || account.email,
      email: account.email,
      language: account.locale ?? "en",
    };
  };

// Starts the worker that mails the signed files (the server calls it once).
export function startSignedCopyWorker(
  tenancy: Pick<AppTenancy, "databaseOf">,
  manager: ReturnType<typeof serverManagers>,
  log = console.warn,
) {
  const queue = realtime.queues?.documentSignedCopy;
  if (!queue) {
    log("no REDIS_URL: the signed documents are not mailed");
    return null;
  }
  const deps = { ...mailDeps(tenancy), manager, read: readFile };
  const worker = queue.work(async ({ data }) => {
    await unlessRefused(
      () => sendSignedCopy(deps, data),
      log,
      "signed document mail failed",
    );
  });
  worker.on("error", (error) => log("signed document mail worker", error));
  return worker;
}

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
  const deps = mailDeps(tenancy);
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
    await sweepSendings(
      { tenancy, dispatch: queueSignerMail, dispatchCopy: queueSignedCopy },
      clock(),
    );
  });
  worker.on("error", (error) => log("document sending sweep worker", error));
  return worker;
}
