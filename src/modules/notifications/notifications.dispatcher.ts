import type { Dispatcher, Notify } from "@softistx/notify";
import { logTransportCode } from "../../mail/bumail";

// The delivery without Redis (development only, production requires it): each
// job runs in this process when due, is never retried and is lost on a stop.
export function inProcessDispatcher(
  deliver: () => Notify["deliver"],
  log: typeof console.warn = console.warn,
): Dispatcher {
  return {
    async enqueue(job) {
      const due = "notBefore" in job ? job.notBefore : undefined;
      const timer = setTimeout(
        () => {
          deliver()(job).catch((error) =>
            logTransportCode(log, "notification delivery failed", error),
          );
        },
        Math.max(0, (due ?? 0) - Date.now()),
      );
      timer.unref();
    },
  };
}
