import { serverAuth } from "../../config/auth";
import { coreMongo, tenancy } from "../../config/db";
import { realtime } from "../../config/redis";
import { organisationSuspended } from "../../core/tenancy/suspension";
import { enqueueDueDates } from "./automations.due";
import { type EngineDeps, runAutomations } from "./automations.engine";

export function serverEngineDeps(): EngineDeps {
  const auth = serverAuth();
  return {
    suspended: (organisationId) =>
      organisationSuspended(coreMongo, organisationId),
    mongo: (organisationId) => tenancy.databaseOf(organisationId),
    timeZone: async (organisationId) =>
      (await coreMongo.db.organisations.findById(organisationId))?.timeZone ??
      "UTC",
    isMember: async (organisationId, accountId) =>
      (await auth.membership.roleOf(organisationId, accountId)) !== null,
  };
}

// Starts the worker that runs the automation rules (the server calls it once;
// it is closed with the Redis, on stop). Without Redis there is no queue and
// no rule runs: only in development, since production requires REDIS_URL.
export function startAutomationWorker(log = console.warn) {
  const queue = realtime.queues?.automationRuns;
  if (!queue) {
    log("no REDIS_URL: automation rules do not run");
    return null;
  }
  const deps = serverEngineDeps();
  const worker = queue.work(
    ({ data, attempt, attempts }) =>
      runAutomations(deps, data, { lastAttempt: attempt >= attempts }),
    { concurrency: 2 },
  );
  worker.on("error", (error) => log("automation runs worker", error));
  const due = realtime.queues?.automationDueDates?.work(async () => {
    await enqueueDueDates(tenancy);
  });
  due?.on("error", (error) => log("automation due dates worker", error));
  return worker;
}
