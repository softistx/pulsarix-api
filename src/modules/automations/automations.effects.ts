import { dayIn } from "@softistx/alxia";
import { GraphQLError } from "graphql";
import type { ObjectId } from "mongodb";
import type { AnyDb } from "../../config/db";
import { addDays, startOfDay } from "../../core/shared/days";
import { CommentsService } from "../comments/public";
import type { ValueInput } from "../fields/public";
import { IssuesService } from "../issues/public";
import { notifyMembers } from "../notifications/public";

// Applies a list of effects to one issue, as one actor, through the same
// services the API's mutations use: validation, activity, live events and
// notifications then behave as for a person. It knows nothing of rules.

export type EffectKind = "assign" | "setField" | "move" | "comment" | "notify";

export type Priority = "none" | "low" | "medium" | "high" | "urgent";

// One effect. Only the members of its kind are read; `setField` sets exactly
// one of `priority`, `dueInDays`, `addLabelIds`, `removeLabelIds`, `custom`.
export interface Effect {
  kind: EffectKind;
  // assign: the member; null unassigns.
  memberId?: string | null;
  priority?: Priority | null;
  // The due date becomes this many days after today (organisation's zone).
  dueInDays?: number | null;
  addLabelIds?: string[] | null;
  removeLabelIds?: string[] | null;
  custom?: { fieldId: string; value: ValueInput | null } | null;
  statusId?: string | null;
  body?: string | null;
  memberIds?: string[] | null;
}

export interface StepResult {
  action: EffectKind;
  outcome: "done" | "skipped" | "failed";
  errorCode: string | null;
}

export interface EffectTarget {
  // The organisation's database (not a transaction).
  mongo: AnyDb;
  organisationId: string;
  timeZone: string;
  isMember: (accountId: string) => Promise<boolean>;
  projectId: ObjectId;
  issueId: ObjectId;
  actorId: string;
  // The activity that caused the effects, and a key unique to this execution:
  // a `notify` repeated under the same key tells nobody twice.
  cause: { activityId: ObjectId | null; key: string };
  now?: (() => Date) | undefined;
}

export interface EffectsProgress {
  // Effects before this index are not run again.
  from?: number;
  // Told after each effect, before the next one starts.
  onStep?: (result: StepResult, index: number) => Promise<void>;
}

// A reference (status, member, label) that is not, or no longer, there.
const GONE = "automations.errors.invalid-rule";

// Refusals that another attempt may not meet: the caller retries.
const TRANSIENT = new Set(["auth.errors.exhausted", "auth.errors.unavailable"]);

type Outcome = Omit<StepResult, "action">;
const done: Outcome = { outcome: "done", errorCode: null };
const skipped: Outcome = { outcome: "skipped", errorCode: null };
const failed = (errorCode: string): Outcome => ({
  outcome: "failed",
  errorCode,
});

const sameDay = (a: Date | null | undefined, b: Date) =>
  a?.getTime() === b.getTime();

function servicesOf(target: EffectTarget) {
  const mongo = target.mongo.as(target.actorId);
  return {
    mongo,
    issues: new IssuesService(
      mongo as never,
      target.isMember,
      target.actorId,
      target.organisationId,
      target.timeZone,
      // An automation is no member: a role condition refuses its moves.
      async () => null,
    ),
    comments: new CommentsService(
      mongo as never,
      target.isMember,
      target.actorId,
      false,
      target.organisationId,
    ),
  };
}

async function apply(
  target: EffectTarget,
  effect: Effect,
  index: number,
): Promise<Outcome> {
  const { mongo, issues, comments } = servicesOf(target);
  const issue = await mongo.db.issues.findById(target.issueId);
  if (!issue?.projectId.equals(target.projectId)) {
    return failed("issues.errors.not-found");
  }
  const projectId = target.projectId.toHexString();
  const update = async (input: Parameters<typeof issues.update>[1]) => {
    await issues.update(issue.id, input, projectId);
    return done;
  };

  switch (effect.kind) {
    case "assign": {
      const memberId = effect.memberId ?? null;
      if (issue.assigneeId === memberId) return skipped;
      if (memberId && !(await target.isMember(memberId))) return failed(GONE);
      return update({ assigneeId: memberId });
    }
    case "move": {
      const statuses = await mongo.db.statuses.findMany({
        filter: { projectId: target.projectId },
      });
      const status = statuses.find((s) => s.id === effect.statusId);
      if (!status) return failed(GONE);
      if (issue.statusId.equals(status._id)) return skipped;
      await issues.move(issue.id, status.id, undefined, undefined, projectId);
      return done;
    }
    case "comment":
      await comments.add(
        issue.id,
        { body: effect.body ?? "", public: false },
        projectId,
      );
      return done;
    case "notify": {
      const wanted = effect.memberIds ?? [];
      const members = await Promise.all(wanted.map(target.isMember));
      const recipientIds = wanted.filter((_, i) => members[i]);
      if (recipientIds.length === 0) return failed(GONE);
      await notifyMembers(mongo as never, {
        organisationId: target.organisationId,
        recipientIds,
        actorId: target.actorId,
        activityId: target.cause.activityId,
        dedupeKey: `${target.cause.key}:${index}`,
        issue,
      });
      return done;
    }
    case "setField":
      break;
  }

  if (effect.priority) {
    if (issue.priority === effect.priority) return skipped;
    return update({ priority: effect.priority });
  }
  if (effect.dueInDays !== null && effect.dueInDays !== undefined) {
    const today = dayIn(target.timeZone, target.now?.() ?? new Date());
    // The day's local midnight: the day the screens read back.
    const dueDate = startOfDay(
      target.timeZone,
      addDays(today, effect.dueInDays),
    );
    if (sameDay(issue.dueDate, dueDate)) return skipped;
    return update({ dueDate });
  }
  if (effect.custom) {
    const { fieldId, value } = effect.custom;
    await issues.update(issue.id, { fields: [{ fieldId, value }] }, projectId);
    return done;
  }
  const add = effect.addLabelIds ?? [];
  const remove = effect.removeLabelIds ?? [];
  const has = new Set(issue.labelIds.map((id) => id.toHexString()));
  const changes =
    add.some((id) => !has.has(id)) || remove.some((id) => has.has(id));
  const known = await mongo.db.labels.findMany({
    filter: { projectId: target.projectId },
  });
  const labels = new Set(known.map((label) => label.id));
  if ([...add, ...remove].some((id) => !labels.has(id))) return failed(GONE);
  if (!changes) return skipped;
  const result = await issues.bulkUpdate(
    [issue.id],
    add.length > 0 ? { addLabelIds: add } : { removeLabelIds: remove },
    projectId,
  );
  const refused = result.failures[0];
  return refused ? failed(refused.code) : done;
}

// Runs the effects in order. A refused one is a `failed` step and the others
// still run; an error that is no refusal (the database, Redis) is thrown.
export async function runEffects(
  target: EffectTarget,
  effects: readonly Effect[],
  { from = 0, onStep }: EffectsProgress = {},
): Promise<StepResult[]> {
  const results: StepResult[] = [];
  for (let index = from; index < effects.length; index++) {
    const effect = effects[index] as Effect;
    let outcome: Outcome;
    try {
      outcome = await apply(target, effect, index);
    } catch (error) {
      const code =
        error instanceof GraphQLError
          ? String(error.extensions["code"] ?? "")
          : "";
      if (!code || TRANSIENT.has(code)) throw error;
      outcome = failed(code);
    }
    const result = { action: effect.kind, ...outcome };
    results.push(result);
    await onStep?.(result, index);
  }
  return results;
}
