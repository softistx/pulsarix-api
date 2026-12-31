import type { TimeEntrySource } from "./time-tracking.model";

export interface LogTimeInput {
  date: string;
  durationSeconds: number;
  note?: string | null | undefined;
  accountId?: string | null | undefined;
  idempotencyKey?: string | null | undefined;
}

// An entry to write, once the rights over it are settled.
export interface NewEntry {
  accountId: string;
  date: string;
  durationSeconds: number;
  note: string | null;
  source: TimeEntrySource;
  idempotencyKey?: string;
}

export interface UpdateTimeEntryInput {
  date?: string | null | undefined;
  durationSeconds?: number | null | undefined;
  note?: string | null | undefined;
  version?: number | null | undefined;
}

// Who is writing, in which organisation.
export interface Writer {
  viewerId: string;
  organisationId: string;
  timeZone: string;
  // Holds `time:manage`: may write and correct other members' time.
  manages: boolean;
  isMember(accountId: string): Promise<boolean>;
}
