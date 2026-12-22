import { realtime } from "../../config/redis";
import { serverEngineDeps } from "../automations/public";
import { runTransitionEffects } from "./workflow.engine";

// Starts the worker that applies the transitions' effects (the server calls it
// once; it is closed with the Redis, on stop). Without Redis no effect runs.
export async function startWorkflowWorker(log = console.warn) {
  const queue = realtime.queues?.workflowRuns;
  if (!queue) {
    log("no REDIS_URL: transition effects do not run");
    return null;
  }
  const deps = await serverEngineDeps();
  const worker = queue.work(
    ({ data, attempt, attempts }) =>
      runTransitionEffects(deps, data, { lastAttempt: attempt >= attempts }),
    { concurrency: 2 },
  );
  worker.on("error", (error) => log("workflow runs worker", error));
  return worker;
}
