import { ConflictError } from "@softistx/mongo";
import { ObjectId } from "mongodb";
import type { AnyDb } from "../../config/db";
import { AUTOMATION_ACTOR } from "../../core/shared/actors";
import { typeOf } from "../issues/public";
import { armedFor, stillDue } from "./automations.due";
import { type Effect, runEffects } from "./automations.effects";
import type { AutomationJob } from "./automations.matcher";
import type {
  AutomationRuleDocument,
  AutomationRunDocument,
} from "./automations.model";
import {
  conditionsHold,
  eventKey,
  outcomeOf,
  sprintTrigger,
  triggerMatches,
} from "./automations.rules";
import type { AutomationsMongo } from "./automations.validation";

export interface EngineDeps {
  mongo: (organisationId: string) => Promise<AnyDb>;
  timeZone: (organisationId: string) => Promise<string>;
  isMember: (organisationId: string, accountId: string) => Promise<boolean>;
  now?: () => Date;
}

const automationsOf = (mongo: AnyDb) =>
  mongo.as(AUTOMATION_ACTOR) as unknown as AutomationsMongo;

// Whether this occurrence is one the rule waits for.
function waitsFor(
  rule: AutomationRuleDocument,
  job: AutomationJob,
  timeZone: string,
): boolean {
  if (job.source === "activity") return triggerMatches(rule.trigger, job);
  if (job.source === "sprint") {
    return rule.trigger.kind === sprintTrigger(job.event);
  }
  return (
    rule.trigger.kind === "dueDatePassed" &&
    armedFor(rule, job.dueDay, timeZone)
  );
}

// A passed due date is checked when its first run starts: the issue may have
// changed since the job was enqueued. Once a run exists, the other rules (and
// a retry) follow, whatever an action did to the issue meanwhile.
async function happened(
  mongo: AutomationsMongo,
  rules: AutomationRuleDocument[],
  job: AutomationJob,
  timeZone: string,
): Promise<boolean> {
  if (job.source !== "due") return true;
  const started = await mongo.db.automationRuns.count({
    ruleId: { $in: rules.map((rule) => rule._id) },
    key: eventKey(job),
  });
  return started > 0 || stillDue(mongo, job, timeZone);
}

// The run of this rule for this occurrence: a new one, or the one an earlier
// attempt left. A rule whose conditions do not hold is recorded `skipped`.
// Null when the issue is gone.
async function claim(
  mongo: AutomationsMongo,
  rule: AutomationRuleDocument,
  job: AutomationJob,
  now: Date,
): Promise<AutomationRunDocument | null> {
  const key = eventKey(job);
  const existing = () =>
    mongo.db.automationRuns.findFirst({ ruleId: rule._id, key });
  const found = await existing();
  if (found) return found;
  const issue = await mongo.db.issues.findById(new ObjectId(job.issueId));
  if (!issue?.projectId.equals(rule.projectId)) return null;
  const holds = conditionsHold(rule.conditions, {
    type: typeOf(issue),
    priority: issue.priority,
    labelIds: issue.labelIds.map((id) => id.toHexString()),
  });
  try {
    return await mongo.db.automationRuns.create({
      ruleId: rule._id,
      projectId: rule.projectId,
      issueId: issue._id,
      issueKey: issue.key,
      key,
      at: now,
      outcome: holds ? null : "skipped",
      actions: rule.actions,
    });
  } catch (error) {
    if (!(error instanceof ConflictError)) throw error;
    return (await existing()) ?? null;
  }
}

// Runs one job: every enabled rule of the project whose trigger matches, in
// the order they were made, each seeing what the earlier ones did.
//
// Idempotency: one run per (rule, occurrence), and each step is recorded as soon
// as its effect is in. A retry resumes after the last recorded step. What
// remains: a crash between an effect and its record repeats that one effect.
// Assignment, field, label and move effects then find the issue already so
// and are skipped, and a notification is deduplicated; a comment would be
// posted twice.
export async function runAutomations(
  deps: EngineDeps,
  job: AutomationJob,
  { lastAttempt = false }: { lastAttempt?: boolean } = {},
): Promise<void> {
  const database = await deps.mongo(job.organisationId);
  const mongo = automationsOf(database);
  const projectId = new ObjectId(job.projectId);
  const project = await mongo.db.projects.findById(projectId);
  if (!project || project.archivedAt) return;
  const rules = await mongo.db.automationRules.findMany({
    filter: { projectId, enabled: true },
    sort: { _id: 1 },
  });
  const timeZone = await deps.timeZone(job.organisationId);
  const matching = rules.filter((rule) => waitsFor(rule, job, timeZone));
  if (matching.length === 0) return;
  if (!(await happened(mongo, matching, job, timeZone))) return;
  for (const rule of matching) {
    const run = await claim(mongo, rule, job, deps.now?.() ?? new Date());
    if (!run || run.outcome) continue;
    const steps = [...run.steps];
    try {
      await runEffects(
        {
          mongo: database,
          organisationId: job.organisationId,
          timeZone,
          isMember: (id) => deps.isMember(job.organisationId, id),
          projectId,
          issueId: run.issueId,
          actorId: AUTOMATION_ACTOR,
          cause: {
            activityId:
              job.source === "activity" ? new ObjectId(job.activityId) : null,
            key: `automation:${rule.id}:${run.key}`,
          },
          now: deps.now,
        },
        run.actions as Effect[],
        {
          from: steps.length,
          onStep: async (step) => {
            steps.push(step);
            await mongo.db.automationRuns.update(run._id, { steps });
          },
        },
      );
    } catch (error) {
      // An infrastructure failure: the job is retried. After the last attempt
      // the run is closed as interrupted, so that it shows.
      if (lastAttempt) {
        await mongo.db.automationRuns.update(run._id, {
          outcome: "failed",
          error: "automations.errors.interrupted",
        });
      }
      throw error;
    }
    await mongo.db.automationRuns.update(run._id, {
      outcome: outcomeOf(steps),
      error: steps.find((s) => s.errorCode)?.errorCode ?? null,
    });
  }
}
