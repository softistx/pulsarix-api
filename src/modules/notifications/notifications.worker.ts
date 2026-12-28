import type { Notify } from "@softistx/notify";
import {
  createRedisDispatcher,
  type NotifyQueues,
  startNotifyWorkers,
} from "@softistx/notify/redis";
import { serverAuth } from "../../config/auth";
import { serverProfiles } from "../../config/clavix";
import { type AppTenancy, coreMongo } from "../../config/db";
import { env } from "../../config/env";
import { mailer } from "../../config/mail";
import { serverPush } from "../../config/push";
import { realtime } from "../../config/redis";
import { logTransportCode } from "../../mail/bumail";
import { useDelivery } from "./notifications.delivery";
import { inProcessDispatcher } from "./notifications.dispatcher";
import { noticeMailer } from "./notifications.mailer";
import { noticeCentre } from "./notifications.notices";
import { contactsOf, type Directory } from "./notifications.recipients";
import { deliveryRender } from "./notifications.render";
import type { NotificationsMongo } from "./services";
import { sweepHandOvers } from "./services";

// Accounts and memberships through janus, names live from Clavix.
export function serverDirectory(): Directory {
  const auth = serverAuth();
  return {
    organisationName: async (organisationId) =>
      (await coreMongo.db.organisations.findById(organisationId))?.name ?? null,
    isMember: async (organisationId, accountId) =>
      (await auth.membership.roleOf(organisationId, accountId)) !== null,
    accounts: async (ids) => {
      const accounts = await auth.accounts.user.findMany(ids);
      // Names are Clavix's, read live; the stored one is the fallback.
      const live = await serverProfiles().profiles(ids);
      return new Map(
        accounts.map((account) => [
          account.id,
          {
            name: live.get(account.id)?.name || account.name,
            email: account.email,
            locale: account.locale,
          },
        ]),
      );
    },
  };
}

// The notice queues as `defineNotifyQueues` defined them, bound to Redis.
function notifyQueues(): NotifyQueues | undefined {
  const { notifyDeliver, notifyPush, notifyMail } = realtime.queues ?? {};
  if (!notifyDeliver || !notifyPush || !notifyMail) return undefined;
  return { deliver: notifyDeliver, push: notifyPush, mail: notifyMail };
}

// Binds what notices leave through and starts their workers (the server calls
// it once, at boot). A malformed push key file throws here.
export async function startNoticeDelivery(log = console.warn) {
  const push = await serverPush();
  const mails = env.UI_ORIGIN.startsWith("https://");
  if (!mails) log("UI_ORIGIN is not https: notification mails are off");
  const queues = notifyQueues();
  const directory = serverDirectory();
  const deliver = (): Notify["deliver"] => noticeCentre(coreMongo).deliver;
  useDelivery({
    dispatcher: queues
      ? createRedisDispatcher(queues)
      : inProcessDispatcher(deliver),
    recipients: contactsOf(directory),
    render: deliveryRender(directory),
    ...(push && { push }),
    ...(mails && {
      mail: noticeMailer(mailer, {
        name: "pulsarix",
        address: env.MAIL_FROM,
      }),
      baseUrl: new URL(env.UI_ORIGIN).origin,
    }),
  });
  if (!queues) {
    log("no REDIS_URL: notifications are delivered in this process");
    return null;
  }
  return startNotifyWorkers(noticeCentre(coreMongo), queues, {
    onError: (error) =>
      logTransportCode(log, "notification delivery worker", error),
    onFailed: ({ queue, error }) =>
      log(`notification delivery failed (${queue}: ${error.name})`),
  });
}

// Starts the worker of the sweep that hands over the rows left behind (the
// server calls it once). Without Redis there is no queue and no sweep: only in
// development.
export function startHandOverWorker(
  tenancy: Pick<AppTenancy, "eachTenant">,
  log = console.warn,
) {
  const queue = realtime.queues?.notificationHandOverSweep;
  if (!queue) {
    log("no REDIS_URL: notifications are not swept");
    return null;
  }
  const worker = queue.work(async () => {
    const results = await tenancy.eachTenant(
      async (tenant, mongo) => {
        // A suspended organisation is read-only: swept once restored.
        if (tenant.suspendedAt) return;
        await sweepHandOvers({
          core: coreMongo,
          mongo: mongo as unknown as NotificationsMongo,
          organisationId: tenant._id.toHexString(),
        });
      },
      { onError: "collect" },
    );
    for (const result of results) {
      if (!result.ok) log("notification sweep failed", result.error);
    }
  });
  worker.on("error", (error) => log("notification sweep worker", error));
  return worker;
}
