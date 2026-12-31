import type { ObjectId } from "mongodb";
import type { AppTenancy } from "../../../config/db";
import { SYSTEM_ACTOR } from "../../../core/shared/actors";
import type { CopyDispatch, MailDispatch } from "../documents.dispatch";
import type { DocumentsMongo } from "../documents.mongo";
import { moveSending } from "../documents.records";
import { LIVE, reminderThreshold } from "../rules";

export interface SweepDeps {
  tenancy: Pick<AppTenancy, "eachTenant">;
  dispatch: MailDispatch;
  dispatchCopy: CopyDispatch;
}

// A copy still waiting this long after the signature is given up.
const COPY_DAYS = 7;

// Every organisation's sendings: expires those past their end, asks for the
// one reminder of those about to end, and queues every e-mail and signed copy
// still waiting.
// Each change is a conditional write, so two instances apply it once.
export async function sweepSendings(deps: SweepDeps, now: Date) {
  const results = await deps.tenancy.eachTenant(
    async (tenant, database) => {
      if (tenant.suspendedAt) return;
      const mongo: DocumentsMongo = database.as(SYSTEM_ACTOR);
      await expireDue(mongo, now);
      await remindDue(mongo, now);
      const organisationId = tenant._id.toHexString();
      await queueWaiting(mongo, organisationId, deps.dispatch, now);
      await queueCopies(mongo, organisationId, deps.dispatchCopy, now);
    },
    { onError: "collect" },
  );
  const failed = results.filter((result) => !result.ok);
  if (failed.length > 0) {
    throw new AggregateError(
      failed.map((result) => result.error),
      "document sending sweep failed",
    );
  }
}

async function expireDue(mongo: DocumentsMongo, now: Date) {
  const due = await mongo.db.documentSendings.findMany({
    filter: { state: { $in: LIVE }, expiresAt: { $lte: now } },
  });
  for (const sending of due) {
    await moveSending(
      mongo,
      sending._id,
      { state: { $in: LIVE }, expiresAt: { $lte: now } },
      { state: "expired", expiredAt: now, pendingMail: null },
      { kind: "expired", at: now },
    );
  }
}

async function remindDue(mongo: DocumentsMongo, now: Date) {
  const where = {
    state: { $in: LIVE },
    expiresAt: { $gt: now, $lte: reminderThreshold(now) },
    autoRemindedAt: null,
    pendingMail: null,
  };
  const due = await mongo.db.documentSendings.findMany({ filter: where });
  for (const sending of due) {
    const no = sending.mailNo + 1;
    await moveSending(
      mongo,
      sending._id as ObjectId,
      { ...where, mailNo: sending.mailNo },
      {
        mailNo: no,
        pendingMail: { no, kind: "reminder" },
        remindedAt: now,
        autoRemindedAt: now,
      },
      { kind: "reminded", at: now },
    );
  }
}

async function queueWaiting(
  mongo: DocumentsMongo,
  organisationId: string,
  dispatch: MailDispatch,
  now: Date,
) {
  const waiting = await mongo.db.documentSendings.findMany({
    filter: {
      pendingMail: { $ne: null },
      state: { $in: LIVE },
      expiresAt: { $gt: now },
    },
  });
  for (const sending of waiting) {
    await dispatch({
      organisationId,
      sendingId: sending._id.toHexString(),
      mail: sending.pendingMail?.no ?? sending.mailNo,
    });
  }
}

async function queueCopies(
  mongo: DocumentsMongo,
  organisationId: string,
  dispatch: CopyDispatch,
  now: Date,
) {
  const since = new Date(now.getTime() - COPY_DAYS * 24 * 60 * 60 * 1000);
  const waiting = await mongo.db.documentSendings.findMany({
    filter: {
      state: "signed",
      "pendingCopies.0": { $exists: true },
      signedAt: { $gt: since },
    } as never,
  });
  for (const sending of waiting) {
    const sendingId = sending._id.toHexString();
    for (const to of sending.pendingCopies) {
      await dispatch({ organisationId, sendingId, to });
    }
  }
}
