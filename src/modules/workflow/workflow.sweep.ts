import type { AppTenancy } from "../../config/db";
import { enqueueOrRetry } from "../../core/shared/enqueue";
import { workflowJobId, workflowQueue } from "./workflow.runs";
import type { WorkflowMongo } from "./workflow.service";

// A run this old without an outcome has, as a rule, lost its job.
const LOST_AFTER_MS = 5 * 60_000;
const PER_PASS = 200;

// Enqueues again the oldest runs of one organisation left without an outcome;
// how many. The runs of a missing or archived project are left out before the
// bound: the engine gives them no outcome, and they would take every place.
export async function enqueueLostRuns(
  mongo: WorkflowMongo,
  organisationId: string,
  now: Date,
  limit = PER_PASS,
): Promise<number> {
  const target = workflowQueue();
  if (!target) return 0;
  const open = await mongo.db.projects.findMany({
    filter: { archivedAt: null },
  });
  const runs = await mongo.db.workflowRuns.findMany({
    filter: {
      outcome: null,
      at: { $lt: new Date(now.getTime() - LOST_AFTER_MS) },
      projectId: { $in: open.map((project) => project._id) },
    },
    sort: { at: 1 },
    limit,
  });
  for (const run of runs) {
    const job = { organisationId, runId: run.id };
    await enqueueOrRetry(target, job, workflowJobId(run.id));
  }
  return runs.length;
}

// Every active organisation. One failing does not stop the others; the job
// fails afterwards, so the queue retries it.
export async function sweepLostRuns(
  tenancy: Pick<AppTenancy, "eachTenant">,
  now = new Date(),
  log: (message: string, error?: unknown) => void = console.warn,
): Promise<number> {
  const results = await tenancy.eachTenant(
    async (tenant, mongo) =>
      // A suspended organisation is read-only: swept again once restored.
      tenant.suspendedAt
        ? 0
        : enqueueLostRuns(
            mongo as unknown as WorkflowMongo,
            tenant._id.toHexString(),
            now,
          ),
    { onError: "collect" },
  );
  let made = 0;
  let failed = 0;
  for (const result of results) {
    if (result.ok) made += result.value;
    else {
      failed += 1;
      log("workflow sweep failed for an organisation", result.error);
    }
  }
  if (failed > 0) {
    throw new Error(`workflow sweep failed for ${failed} organisation(s)`);
  }
  return made;
}
