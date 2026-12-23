import { serverAuth } from "../../config/auth";
import { serverProfiles } from "../../config/clavix";
import { type AppTenancy, coreMongo, tenancy } from "../../config/db";
import { env } from "../../config/env";
import { mailer } from "../../config/mail";
import { realtime } from "../../config/redis";
import { logTransportCode } from "../../mail/bumail";
import type { NotificationsMongo } from "./services";
import { type DigestDeps, sendDigest, sweepHandOvers } from "./services";

// The digest's reach into the running server: the organisation databases
// through the process's tenancy store, the accounts and memberships through
// janus, the mail through the server's mailer.
export function serverDigestDeps(): DigestDeps {
  const auth = serverAuth();
  return {
    mongo: async (organisationId) =>
      (await tenancy.databaseOf(
        organisationId,
      )) as unknown as NotificationsMongo,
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
    mailer,
    from: { name: "pulsarix", address: env.MAIL_FROM },
    uiOrigin: env.UI_ORIGIN,
  };
}

// Starts the worker that mails the digests (the server calls it once; it is
// closed with the Redis, on stop). Without Redis there is no queue and no
// digest: only in development, since production requires REDIS_URL.
export function startDigestWorker(log = console.warn) {
  const queue = realtime.queues?.notificationDigest;
  if (!queue) {
    log("no REDIS_URL: notification digests are not sent");
    return null;
  }
  const deps = serverDigestDeps();
  const worker = queue.work(
    async ({ data }) => {
      try {
        await sendDigest(deps, data);
      } catch (error) {
        logTransportCode(log, "notification digest failed", error);
        throw error;
      }
    },
    {
      concurrency: 2,
    },
  );
  worker.on("error", (error) => log("notification digest worker", error));
  return worker;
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
      async (tenant, mongo) =>
        sweepHandOvers({
          core: coreMongo,
          mongo: mongo as unknown as NotificationsMongo,
          organisationId: tenant._id.toHexString(),
        }),
      { onError: "collect" },
    );
    for (const result of results) {
      if (!result.ok) log("notification sweep failed", result.error);
    }
  });
  worker.on("error", (error) => log("notification sweep worker", error));
  return worker;
}
