import { realtime } from "../../config/redis";
import type { Moved } from "../issues/public";
import type { TransitionDocument } from "./workflow.model";
import type { WorkflowMongo } from "./workflow.service";

export interface WorkflowJob {
  organisationId: string;
  runId: string;
}

export interface WorkflowQueue {
  add(data: WorkflowJob, options: { id: string }): Promise<unknown>;
  get(id: string): Promise<{ state: string } | undefined>;
  retry(id: string): Promise<unknown>;
}

// One id per run, for the move and the sweep: the queue keeps one job of each.
export const workflowJobId = (runId: string) => `workflow-${runId}`;

let queue: WorkflowQueue | undefined = realtime.queues?.workflowRuns;

export const workflowQueue = () => queue;

// Specs swap the queue; answers the function that puts the server's back.
export function useWorkflowQueue(next: WorkflowQueue | undefined): () => void {
  const previous = queue;
  queue = next;
  return () => {
    queue = previous;
  };
}

// Records the run of a move in its transaction, and answers the job to enqueue
// once it has committed. Without Redis there is no queue and no effect runs. A
// job that cannot be enqueued (Redis down, or a crash right after the commit)
// leaves its run without an outcome: the sweep (workflow.sweep.ts) enqueues it
// again.
export function runRecorder(
  mongo: WorkflowMongo,
  transition: TransitionDocument,
  organisationId: string,
): Moved {
  return async (issue) => {
    const target = queue;
    if (!target) return [];
    const run = await mongo.db.workflowRuns.create({
      transitionId: transition.id,
      projectId: issue.projectId,
      issueId: issue._id,
      issueKey: issue.key,
      at: new Date(),
      actions: transition.effects,
    });
    return [
      async () => {
        const job = { organisationId, runId: run.id };
        await target.add(job, { id: workflowJobId(run.id) });
      },
    ];
  };
}
