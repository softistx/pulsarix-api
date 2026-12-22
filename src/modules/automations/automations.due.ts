import { QueueError } from "@softistx/redis";
import { ObjectId } from "mongodb";
import type { AppTenancy } from "../../config/db";
import { addDays, dayIn, startOfDay } from "../../core/shared/days";
import {
  type AutomationJob,
  type AutomationQueue,
  automationQueue,
} from "./automations.matcher";
import type { AutomationRuleDocument } from "./automations.model";
import { DUE_LOOKBACK_DAYS, eventKey } from "./automations.rules";
import type { AutomationsMongo } from "./automations.validation";

const FINISHED = ["done", "cancelled"] as const;

type DueJob = Extract<AutomationJob, { source: "due" }>;

// A rule leaves alone the days that had passed before it was armed.
export const armedFor = (
  rule: AutomationRuleDocument,
  dueDay: string,
  timeZone: string,
) => dayIn(timeZone, rule.armedAt) <= dueDay;

// The issue still has that due day and is neither done nor cancelled.
export async function stillDue(
  mongo: AutomationsMongo,
  job: DueJob,
  timeZone: string,
): Promise<boolean> {
  const issue = await mongo.db.issues.findById(new ObjectId(job.issueId));
  if (!issue?.dueDate || dayIn(timeZone, issue.dueDate) !== job.dueDay) {
    return false;
  }
  const status = await mongo.db.statuses.findById(issue.statusId);
  return !FINISHED.some((category) => category === status?.category);
}

// The due jobs of one project: an issue due in the window for which some armed
// rule has no finished run. A done or cancelled issue counts only once a run
// has started: the other rules still follow, as in the engine.
async function dueJobs(
  mongo: AutomationsMongo,
  rules: AutomationRuleDocument[],
  project: { organisationId: string; projectId: ObjectId; timeZone: string },
  now: Date,
): Promise<DueJob[]> {
  const { organisationId, projectId, timeZone } = project;
  const today = dayIn(timeZone, now);
  const finished = await mongo.db.statuses.findMany({
    filter: { projectId, category: { $in: [...FINISHED] } },
  });
  const closed = new Set(finished.map((status) => status._id.toHexString()));
  const issues = await mongo.db.issues.findMany({
    filter: {
      projectId,
      dueDate: {
        $gte: startOfDay(timeZone, addDays(today, -DUE_LOOKBACK_DAYS)),
        $lt: startOfDay(timeZone, today),
      },
    },
    sort: { dueDate: 1 },
  });
  const candidates = issues.map((issue) => ({
    closed: closed.has(issue.statusId.toHexString()),
    job: {
      source: "due" as const,
      organisationId,
      projectId: projectId.toHexString(),
      issueId: issue.id,
      dueDay: dayIn(timeZone, issue.dueDate as Date),
    },
  }));
  const runs = await mongo.db.automationRuns.findMany({
    filter: {
      ruleId: { $in: rules.map((rule) => rule._id) },
      key: { $in: candidates.map(({ job }) => eventKey(job)) },
    },
  });
  const started = new Set(runs.map((run) => run.key));
  const ran = new Set(
    runs
      .filter((run) => run.outcome !== null)
      .map((run) => `${run.ruleId}:${run.key}`),
  );
  return candidates
    .filter(({ job, closed }) => !closed || started.has(eventKey(job)))
    .map(({ job }) => job)
    .filter((job) =>
      rules.some(
        (rule) =>
          armedFor(rule, job.dueDay, timeZone) &&
          !ran.has(`${rule._id}:${eventKey(job)}`),
      ),
    );
}

// One job per issue and due day. The queue ignores an id it still stores, a job
// that failed for good included: that one is put back to waiting. A job waiting,
// delayed or running is left alone.
async function enqueueJob(target: AutomationQueue, job: DueJob) {
  const id = `automation-due-${job.issueId}-${job.dueDay}`;
  if ((await target.get(id))?.state !== "failed") {
    await target.add(job, { id });
    return;
  }
  try {
    await target.retry(id);
  } catch (error) {
    // Another sweep put it back first, or the queue dropped it meanwhile.
    if (!(error instanceof QueueError && error.code === "NOT_FOUND")) {
      throw error;
    }
  }
}

// Enqueues the runs of one organisation's passed due dates; how many.
export async function enqueueDue(
  mongo: AutomationsMongo,
  organisation: { id: string; timeZone: string },
  now: Date,
): Promise<number> {
  const target = automationQueue();
  if (!target) return 0;
  const rules = await mongo.db.automationRules.findMany({
    filter: { enabled: true, "trigger.kind": "dueDatePassed" },
  });
  let made = 0;
  for (const id of new Set(rules.map((rule) => rule.projectId.toHexString()))) {
    const projectId = new ObjectId(id);
    const project = await mongo.db.projects.findById(projectId);
    if (!project || project.archivedAt) continue;
    const jobs = await dueJobs(
      mongo,
      rules.filter((rule) => rule.projectId.equals(projectId)),
      {
        organisationId: organisation.id,
        projectId,
        timeZone: organisation.timeZone,
      },
      now,
    );
    for (const job of jobs) await enqueueJob(target, job);
    made += jobs.length;
  }
  return made;
}

// Every active organisation. One failing does not stop the others; the job
// fails afterwards, so the queue retries it.
export async function enqueueDueDates(
  tenancy: Pick<AppTenancy, "eachTenant">,
  now = new Date(),
  log: (message: string, error?: unknown) => void = console.warn,
): Promise<number> {
  const results = await tenancy.eachTenant(
    (tenant, mongo) =>
      enqueueDue(
        mongo as unknown as AutomationsMongo,
        { id: tenant._id.toHexString(), timeZone: tenant.timeZone },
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
      log("automation due dates failed for an organisation", result.error);
    }
  }
  if (failed > 0) {
    throw new Error(
      `automation due dates failed for ${failed} organisation(s)`,
    );
  }
  return made;
}
