import { dayIn } from "@softistx/alxia";
import { ConflictError } from "@softistx/mongo";
import type { AfterCommit } from "../../../core/shared/after-commit";
import { idOrInvalid } from "../../../core/shared/ids";
import { assertProjectWritable } from "../../issues/public";
import { isProjectArchived } from "../../projects/public";
import { noTimer } from "../time-tracking.errors";
import type {
  RunningTimerDocument,
  TimeEntryDocument,
} from "../time-tracking.model";
import { noteOf, type TimerOutcome, timedSpan } from "../time-tracking.rules";
import type { Writer } from "../time-tracking.types";
import type {
  TimeTrackingMongo,
  TimeTrackingService,
} from "./time-tracking.service";

export interface StoppedTimerView {
  issueId: string;
  startedAt: Date;
  stoppedAt: Date;
  outcome: TimerOutcome;
  entry: TimeEntryDocument | null;
}

export interface StartedTimerView {
  timer: RunningTimerDocument;
  stopped: StoppedTimerView | null;
}

// The viewer's running timer. `now` is always the caller's.
export class TimerService {
  constructor(
    private readonly mongo: TimeTrackingMongo,
    private readonly entries: TimeTrackingService,
    private readonly writer: Writer,
  ) {}

  mine(): Promise<RunningTimerDocument | null> {
    return this.mongo.db.runningTimers.findOne({
      accountId: this.writer.viewerId,
    });
  }

  // Starts a timer on the issue; one running elsewhere is stopped and saved in
  // the same transaction. On the issue already timed, nothing changes.
  async start(issueId: string, now: Date): Promise<StartedTimerView> {
    const target = idOrInvalid(issueId, "issueId");
    const accountId = this.writer.viewerId;
    return this.entries.write(
      async (tx, later) => {
        const running = await tx.db.runningTimers.findOne({ accountId });
        if (running?.issueId.equals(target)) {
          return { timer: running, stopped: null };
        }
        await this.entries.writableIssue(tx, target);
        const stopped = running
          ? await this.close(tx, later, running, now, null)
          : null;
        const timer = await tx.db.runningTimers.create({
          issueId: target,
          accountId,
          startedAt: now,
        });
        return { timer, stopped };
      },
      // Another start of the same person won: read its timer and go again.
      { beaten: (error) => error instanceof ConflictError },
    );
  }

  // Refused (409) on an archived project: the timer stays, to be saved once
  // the project is back, or discarded.
  async stop(
    note: string | null | undefined,
    now: Date,
  ): Promise<StoppedTimerView> {
    return this.entries.write(async (tx, later) => {
      const running = await tx.db.runningTimers.findOne({
        accountId: this.writer.viewerId,
      });
      if (!running) throw noTimer();
      if (timedSpan(running.startedAt, now).outcome !== "tooShort") {
        const issue = await tx.db.issues.findById(running.issueId);
        if (issue) await assertProjectWritable(tx, issue.projectId);
      }
      return this.close(tx, later, running, now, noteOf(note));
    });
  }

  // Drops the timer without saving. Answers whether one was running.
  async discard(): Promise<boolean> {
    const running = await this.mine();
    if (!running) return false;
    await this.mongo.db.runningTimers.hardDelete(running._id);
    return true;
  }

  // Removes the timer and saves its time where it still can be: a timer whose
  // issue is gone or archived must not block a switch (`unsaved`).
  private async close(
    tx: TimeTrackingMongo,
    later: AfterCommit[],
    running: RunningTimerDocument,
    now: Date,
    note: string | null,
  ): Promise<StoppedTimerView> {
    await tx.db.runningTimers.hardDelete(running._id);
    const { startedAt } = running;
    const span = timedSpan(startedAt, now);
    const closed = (
      outcome: TimerOutcome,
      entry: TimeEntryDocument | null = null,
    ): StoppedTimerView => ({
      issueId: running.issueId.toHexString(),
      startedAt,
      stoppedAt: now,
      outcome,
      entry,
    });
    if (span.outcome === "tooShort") return closed("tooShort");
    const issue = await tx.db.issues.findById(running.issueId);
    if (!issue || (await isProjectArchived(tx, issue.projectId))) {
      return closed("unsaved");
    }
    await this.entries.writableIssue(tx, issue._id);
    const entry = await this.entries.record(tx, later, issue, {
      accountId: running.accountId,
      date: dayIn(this.writer.timeZone, startedAt),
      durationSeconds: span.seconds,
      note,
      source: "timer",
    });
    return closed(span.outcome, entry);
  }
}
