import { exhausted } from "../../../core/shared/errors";
import { retryWriteConflicts } from "../../../core/shared/locked";
import {
  announceNotices,
  type NotificationsMongo,
  writeMembersNotice,
} from "../../notifications/public";
import type { RunningTimerDocument } from "../time-tracking.model";
import { LONG_TIMER_MS } from "../time-tracking.rules";
import type { TimeTrackingMongo } from "./time-tracking.service";

// Tells the owners of the timers of one organisation that have run long: once
// per timer, claimed in the transaction that writes the notice, so a run may be
// repeated or doubled.
export class TimerReminderService {
  constructor(
    private readonly mongo: TimeTrackingMongo,
    private readonly organisation: {
      organisationId: string;
      isMember(accountId: string): Promise<boolean>;
    },
  ) {}

  // Answers how many owners were told.
  async remind(now: Date): Promise<number> {
    const long = await this.mongo.db.runningTimers.findMany({
      filter: {
        remindedAt: null,
        startedAt: { $lte: new Date(now.getTime() - LONG_TIMER_MS) },
      },
    });
    let told = 0;
    for (const timer of long) {
      // Who left the organisation is not told, and their timer goes.
      if (!(await this.organisation.isMember(timer.accountId))) {
        await this.mongo.db.runningTimers.hardDelete(timer._id);
        continue;
      }
      told += await this.tell(timer, now);
    }
    return told;
  }

  private async tell(timer: RunningTimerDocument, now: Date): Promise<number> {
    const { organisationId } = this.organisation;
    const created = await retryWriteConflicts(
      () =>
        this.mongo.transaction(async (tx) => {
          const claimed = await tx.db.runningTimers.findById(timer._id);
          if (!claimed || claimed.remindedAt !== null) return [];
          await tx.db.runningTimers.update(timer._id, { remindedAt: now });
          const issue = await tx.db.issues.findById(claimed.issueId);
          if (!issue) return [];
          return writeMembersNotice(tx as unknown as NotificationsMongo, {
            organisationId,
            kind: "timerRunning",
            recipientIds: [claimed.accountId],
            actorId: claimed.accountId,
            activityId: null,
            dedupeKey: `timer:${timer._id.toHexString()}`,
            issue,
          });
        }),
      exhausted,
    );
    if (created.length === 0) return 0;
    await announceNotices(created, organisationId);
    return created.length;
  }
}
