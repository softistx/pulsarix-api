import { ObjectId } from "mongodb";
import type { AnyDb } from "../../config/db";
import { AUTOMATION_ACTOR } from "../../core/shared/actors";
import { type EngineDeps, runRecorded } from "../automations/public";
import type { WorkflowJob } from "./workflow.runs";
import type { WorkflowMongo } from "./workflow.service";

const workflowsOf = (mongo: AnyDb) =>
  mongo.as(AUTOMATION_ACTOR) as unknown as WorkflowMongo;

// Applies the effects of one run, as the automation actor, so that they set off
// no automation rule. No effect moves an issue, so there is no loop.
export async function runTransitionEffects(
  deps: EngineDeps,
  job: WorkflowJob,
  { lastAttempt = false }: { lastAttempt?: boolean } = {},
): Promise<void> {
  // The run keeps no outcome, so the sweep queues it again once restored.
  if (await deps.suspended(job.organisationId)) return;
  const database = await deps.mongo(job.organisationId);
  const mongo = workflowsOf(database);
  const run = await mongo.db.workflowRuns.findById(new ObjectId(job.runId));
  if (!run || run.outcome) return;
  const project = await mongo.db.projects.findById(run.projectId);
  if (!project || project.archivedAt) return;
  await runRecorded(
    {
      mongo: database,
      organisationId: job.organisationId,
      timeZone: await deps.timeZone(job.organisationId),
      isMember: (id) => deps.isMember(job.organisationId, id),
      projectId: run.projectId,
      issueId: run.issueId,
      actorId: AUTOMATION_ACTOR,
      cause: { activityId: null, key: `workflow:${run.id}` },
      now: deps.now,
    },
    run,
    (progress) => mongo.db.workflowRuns.update(run._id, progress),
    lastAttempt,
  );
}
