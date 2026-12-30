import { toObjectId } from "@softistx/mongo";
import { tenancy } from "../src/config/db";
import type { TimeTrackingMongo } from "../src/modules/time-tracking/services";

const stoppedFields = `issueId startedAt stoppedAt outcome
  entry { id issueId accountId date durationSeconds note source }`;
export const Start = `mutation($issueId: ID!) {
  startTimer(issueId: $issueId) {
    timer { id issueId startedAt }
    stopped { ${stoppedFields} }
  }
}`;
export const Stop = `mutation($note: String) {
  stopTimer(note: $note) { ${stoppedFields} }
}`;
export const Discard = `mutation { discardTimer }`;
export const Mine = `query { myTimer { id issueId startedAt issue { id } } }`;

export interface Stopped {
  issueId: string;
  startedAt: string;
  stoppedAt: string;
  outcome: string;
  entry: {
    id: string;
    issueId: string;
    accountId: string;
    date: string;
    durationSeconds: number;
    note: string | null;
    source: string;
  } | null;
}
export interface Started {
  startTimer: {
    timer: { id: string; issueId: string; startedAt: string };
    stopped: Stopped | null;
  };
}
export interface Running {
  myTimer: {
    id: string;
    issueId: string;
    startedAt: string;
    issue: { id: string } | null;
  } | null;
}

export const trackingDatabase = async (organisationId: string) =>
  (await tenancy.databaseOf(organisationId)) as unknown as TimeTrackingMongo;

// Specs never wait: a timer's start is moved back instead.
export async function startedAgo(
  organisationId: string,
  accountId: string,
  seconds: number,
): Promise<Date> {
  const mongo = await trackingDatabase(organisationId);
  const startedAt = new Date(Date.now() - seconds * 1000);
  await mongo.db.runningTimers.updateMany({ accountId }, { startedAt });
  return startedAt;
}

export async function timersOn(organisationId: string, issueId?: string) {
  const mongo = await trackingDatabase(organisationId);
  return mongo.db.runningTimers.findMany({
    filter: issueId ? { issueId: toObjectId(issueId) } : {},
  });
}
