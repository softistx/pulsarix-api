import { dayIn } from "@softistx/alxia";
import {
  type AfterCommit,
  runAfterCommit,
} from "../../../core/shared/after-commit";
import type { FieldChange } from "../../../core/shared/changes";
import { exhausted, invalid, required } from "../../../core/shared/errors";
import { idOrInvalid } from "../../../core/shared/ids";
import {
  type RetryOptions,
  retryWriteConflicts,
} from "../../../core/shared/locked";
import { priceOf } from "../../billing/public";
import {
  assertProjectWritable,
  type IssueDocument,
  issueChanged,
  issueNotFound,
} from "../../issues/public";
import {
  entryBilled,
  entryNotFound,
  futureDate,
  notYourTime,
  sameIssue,
  staleEntry,
  unknownMember,
} from "../time-tracking.errors";
import type { TimeEntryDocument } from "../time-tracking.model";
import { entryChanges, movedChanges, noteOf } from "../time-tracking.rules";
import type {
  LogTimeInput,
  NewEntry,
  TimeTrackingMongo,
  UpdateTimeEntryInput,
  Writer,
} from "../time-tracking.types";

// The time of issues: every write runs in one transaction that also writes the
// issue's history (and, through it, tells the member time was logged for).
export class TimeTrackingService {
  constructor(
    private readonly mongo: TimeTrackingMongo,
    private readonly writer: Writer,
  ) {}

  async log(issueId: string, input: LogTimeInput): Promise<TimeEntryDocument> {
    const target = idOrInvalid(issueId, "issueId");
    const { viewerId, manages } = this.writer;
    const accountId = input.accountId ?? viewerId;
    if (accountId !== viewerId) {
      if (!manages) throw notYourTime();
      if (!(await this.writer.isMember(accountId))) throw unknownMember();
    }
    this.assertPast(input.date);
    return this.write(async (tx, later) => {
      const issue = await this.writableIssue(tx, target);
      return this.record(tx, later, issue, {
        accountId,
        date: input.date,
        durationSeconds: input.durationSeconds,
        note: noteOf(input.note),
        source: "manual",
      });
    });
  }

  async update(
    id: string,
    input: UpdateTimeEntryInput,
  ): Promise<TimeEntryDocument> {
    const issues = required(input, ["date", "durationSeconds"]);
    if (issues.length > 0) throw invalid(issues);
    const entryId = idOrInvalid(id);
    const { date, durationSeconds, note, version } = input;
    if (date) this.assertPast(date);
    return this.write(async (tx, later) => {
      const found = await this.openEntry(tx, entryId);
      const issue = await this.writableIssue(tx, found.issueId);
      if (typeof version === "number" && found.version !== version) {
        throw staleEntry();
      }
      const entry = await tx.db.timeEntries.update(found._id, {
        ...(date && { date }),
        ...(durationSeconds && { durationSeconds }),
        ...(note !== undefined && { note: noteOf(note) }),
      });
      if (!entry) throw entryNotFound();
      later.push(
        ...(await this.journal(tx, issue, entryChanges(found, entry))),
      );
      return entry;
    });
  }

  // Answers the entry's id.
  async remove(id: string): Promise<string> {
    const entryId = idOrInvalid(id);
    return this.write(async (tx, later) => {
      const found = await this.openEntry(tx, entryId);
      const issue = await this.writableIssue(tx, found.issueId);
      await tx.db.timeEntries.hardDelete(found._id);
      later.push(...(await this.journal(tx, issue, entryChanges(found, null))));
      return found.id;
    });
  }

  // Moves all the time of one issue to another; answers the target.
  async move(fromIssueId: string, toIssueId: string): Promise<IssueDocument> {
    const fromId = idOrInvalid(fromIssueId, "fromIssueId");
    const toId = idOrInvalid(toIssueId, "toIssueId");
    if (fromId.equals(toId)) throw sameIssue();
    if (!this.writer.manages) throw notYourTime();
    return this.write(async (tx, later) => {
      const from = await this.writableIssue(tx, fromId);
      const to = await this.writableIssue(tx, toId);
      const entries = await tx.db.timeEntries.findMany({
        filter: { issueId: from._id },
      });
      if (entries.length === 0) return to;
      if (entries.some((entry) => entry.billingId)) throw entryBilled();
      await this.relocate(tx, entries, from, to);
      const seconds = entries.reduce(
        (sum, entry) => sum + entry.durationSeconds,
        0,
      );
      later.push(
        ...(await this.journal(tx, from, movedChanges(seconds, "from"))),
        ...(await this.journal(tx, to, movedChanges(seconds, "to"))),
      );
      return to;
    });
  }

  // Puts the entries under `to`. A move to another project prices each
  // member's again; within a project they keep their rate.
  private async relocate(
    tx: TimeTrackingMongo,
    entries: TimeEntryDocument[],
    from: IssueDocument,
    to: IssueDocument,
  ) {
    const moved = { issueId: to._id, projectId: to.projectId };
    if (from.projectId.equals(to.projectId)) {
      await tx.db.timeEntries.updateMany(
        { issueId: from._id },
        { $set: moved },
      );
      return;
    }
    for (const accountId of new Set(entries.map((entry) => entry.accountId))) {
      const price = await priceOf(
        tx,
        { accountId, projectId: to.projectId },
        this.writer.currency,
      );
      await tx.db.timeEntries.updateMany(
        { issueId: from._id, accountId },
        { $set: { ...moved, ...price } },
      );
    }
  }

  // Writes one entry with its history row, inside `write`.
  async record(
    tx: TimeTrackingMongo,
    later: AfterCommit[],
    issue: IssueDocument,
    values: NewEntry,
  ): Promise<TimeEntryDocument> {
    const entry = await tx.db.timeEntries.create({
      issueId: issue._id,
      projectId: issue.projectId,
      loggedBy: this.writer.viewerId,
      ...values,
      ...(await priceOf(
        tx,
        { accountId: values.accountId, projectId: issue.projectId },
        this.writer.currency,
      )),
    });
    later.push(...(await this.journal(tx, issue, entryChanges(null, entry))));
    return entry;
  }

  // Runs `work` in a transaction; the live events it collects in `later` go
  // out once it has committed.
  async write<T>(
    work: (tx: TimeTrackingMongo, later: AfterCommit[]) => Promise<T>,
    options?: RetryOptions,
  ): Promise<T> {
    let later: AfterCommit[] = [];
    const result = await retryWriteConflicts(
      () =>
        this.mongo.transaction(async (tx) => {
          later = [];
          return work(tx as TimeTrackingMongo, later);
        }),
      exhausted,
      options,
    );
    await runAfterCommit(later);
    return result;
  }

  private journal(
    tx: TimeTrackingMongo,
    issue: IssueDocument,
    changes: FieldChange[],
  ) {
    return issueChanged(tx as never, {
      verb: "updated",
      issue,
      actorId: this.writer.viewerId,
      organisationId: this.writer.organisationId,
      changes,
    });
  }

  // The issue, of a project that takes writes (an archived one refuses, 409).
  async writableIssue(
    tx: TimeTrackingMongo,
    id: IssueDocument["_id"],
  ): Promise<IssueDocument> {
    const issue = await tx.db.issues.findById(id);
    if (!issue) throw issueNotFound();
    await assertProjectWritable(tx, issue.projectId, { lock: true });
    return issue;
  }

  // An entry the viewer may correct: theirs, or any with `time:manage`.
  private async ownEntry(
    tx: TimeTrackingMongo,
    id: TimeEntryDocument["_id"],
  ): Promise<TimeEntryDocument> {
    const entry = await tx.db.timeEntries.findById(id);
    const { viewerId, manages } = this.writer;
    if (!entry || (entry.accountId !== viewerId && !manages)) {
      throw entryNotFound();
    }
    return entry;
  }

  // As `ownEntry`, refusing one that is billed.
  private async openEntry(
    tx: TimeTrackingMongo,
    id: TimeEntryDocument["_id"],
  ): Promise<TimeEntryDocument> {
    const entry = await this.ownEntry(tx, id);
    if (entry.billingId) throw entryBilled();
    return entry;
  }

  private assertPast(date: string) {
    if (date > dayIn(this.writer.timeZone, new Date())) throw futureDate();
  }
}
