import { serverAuth } from "../../config/auth";
import { type AppTenancy, tenancy } from "../../config/db";
import { realtime } from "../../config/redis";
import { TimerReminderService } from "./services";

// Tells the long timers of every organisation that tracks time and is not
// suspended. One organisation's failure does not stop the others; any failure
// fails the job, which runs again.
export async function remindLongTimers(
  organisations: Pick<AppTenancy, "eachTenant">,
  isMember: (organisationId: string, accountId: string) => Promise<boolean>,
  now = new Date(),
  log: (message: string, error?: unknown) => void = console.warn,
): Promise<number> {
  const results = await organisations.eachTenant(
    async (tenant, mongo) => {
      if (tenant.suspendedAt || !tenant.timeTracking) return 0;
      const organisationId = tenant._id.toHexString();
      return new TimerReminderService(mongo, {
        organisationId,
        isMember: (accountId) => isMember(organisationId, accountId),
      }).remind(now);
    },
    { onError: "collect" },
  );
  let told = 0;
  let failures = 0;
  for (const result of results) {
    if (result.ok) told += result.value;
    else {
      failures++;
      log("timer reminder", result.error);
    }
  }
  if (failures > 0) {
    throw new Error(`timer reminders failed on ${failures} organisation(s)`);
  }
  return told;
}

// Starts the worker of the sweep (the server calls it once). Without Redis
// there is no queue: only in development, since production requires REDIS_URL.
export function startTimerReminderWorker(log = console.warn) {
  const queue = realtime.queues?.timerReminders;
  if (!queue) {
    log("no REDIS_URL: long timers are not told");
    return null;
  }
  const auth = serverAuth();
  const worker = queue.work(async () => {
    await remindLongTimers(
      tenancy,
      async (organisationId, accountId) =>
        (await auth.membership.roleOf(organisationId, accountId)) !== null,
    );
  });
  worker.on("error", (error) => log("timer reminders worker", error));
  return worker;
}
