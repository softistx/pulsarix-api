import type { z } from "zod";
import type { AnyDb } from "../../config/db";
import { realtime } from "../../config/redis";
import { AUTOMATION_ACTOR } from "../../core/shared/actors";
import type { AfterCommit } from "../../core/shared/after-commit";
import type { ActivityRecorded } from "../activity/public";
import type { SprintEvent } from "../sprints/public";
import type { automationRuns } from "./automations.queues";
import {
  kindsOf,
  SPRINT_EVENT_ISSUES,
  sprintTrigger,
} from "./automations.rules";
import type { AutomationsMongo } from "./automations.validation";

export type AutomationJob = z.input<typeof automationRuns.schema>;

export interface AutomationQueue {
  add(data: AutomationJob, options: { id: string }): Promise<unknown>;
  get(id: string): Promise<{ state: string } | undefined>;
  retry(id: string): Promise<void>;
}

let queue: AutomationQueue | undefined = realtime.queues?.automationRuns;

export const automationQueue = () => queue;

// Specs swap the queue; answers the function that puts the server's back.
export function useAutomationQueue(
  next: AutomationQueue | undefined,
): () => void {
  const previous = queue;
  queue = next;
  return () => {
    queue = previous;
  };
}

// Inside the transaction that journalled a change: when an enabled rule of the
// project has a trigger of a kind this change can set off, answers the job to
// enqueue once it has committed. Rules are matched and run by the worker. What
// an automation itself changed is never enqueued, so rules cannot loop. A job
// that cannot be enqueued (Redis down, or a crash right after the commit) is
// lost.
export async function enqueueAutomations(
  mongo: AnyDb,
  recorded: ActivityRecorded,
): Promise<AfterCommit | undefined> {
  const { activity, issue, changes, organisationId } = recorded;
  const target = queue;
  if (!target || activity.actorId === AUTOMATION_ACTOR) return undefined;
  const kinds = kindsOf({ verb: activity.verb, changes });
  if (kinds.length === 0) return undefined;
  const rules = await (
    mongo as unknown as AutomationsMongo
  ).db.automationRules.count({
    projectId: issue.projectId,
    enabled: true,
    "trigger.kind": { $in: kinds },
  });
  if (rules === 0) return undefined;
  const job: AutomationJob = {
    source: "activity",
    organisationId,
    projectId: issue.projectId.toHexString(),
    issueId: issue.id,
    activityId: activity.id,
    verb: activity.verb as "created" | "updated" | "moved",
    changes: changes.map(({ field, from, to }) => ({ field, from, to })),
  };
  return async () => {
    await target.add(job, { id: `automation-${activity.id}` });
  };
}

// The same for a sprint that starts or closes: one job per issue of the event,
// at most SPRINT_EVENT_ISSUES of them.
export async function enqueueSprintAutomations(
  mongo: AnyDb,
  sprint: SprintEvent,
  log: (message: string) => void = console.warn,
): Promise<AfterCommit | undefined> {
  const target = queue;
  if (!target || sprint.issueIds.length === 0) return undefined;
  const rules = await (
    mongo as unknown as AutomationsMongo
  ).db.automationRules.count({
    projectId: sprint.projectId,
    enabled: true,
    "trigger.kind": sprintTrigger(sprint.event),
  });
  if (rules === 0) return undefined;
  const sprintId = sprint.sprintId.toHexString();
  return async () => {
    const left = sprint.issueIds.length - SPRINT_EVENT_ISSUES;
    if (left > 0) {
      log(
        `automations: sprint ${sprintId} ${sprint.event}: ${left} issue(s) beyond the first ${SPRINT_EVENT_ISSUES} set off no rule`,
      );
    }
    await Promise.all(
      sprint.issueIds.slice(0, SPRINT_EVENT_ISSUES).map((id) => {
        const issueId = id.toHexString();
        return target.add(
          {
            source: "sprint",
            organisationId: sprint.organisationId,
            projectId: sprint.projectId.toHexString(),
            issueId,
            sprintId,
            event: sprint.event,
          },
          { id: `automation-sprint-${sprintId}-${sprint.event}-${issueId}` },
        );
      }),
    );
  };
}
