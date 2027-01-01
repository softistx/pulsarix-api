import type { ObjectId } from "mongodb";
import { z } from "zod";
import type { FieldIssue } from "../../../core/shared/errors";
import { wordsFilter } from "../../../core/shared/search-words";
import type { SendingState, Signer } from "../models";

export const SENDING_DAYS = 30;
export const REMINDER_DAYS = 3;
// A link stays valid beside the newer ones: past this many, the oldest stops.
export const MAX_LINKS = 10;
export const MAX_REASON = 500;

const DAY = 24 * 60 * 60_000;

export const endOf = (from: Date) =>
  new Date(from.getTime() + SENDING_DAYS * DAY);

// The states a signer can still act on, and that expire.
export const LIVE: SendingState[] = ["sent", "opened"];

type Dated = { state: SendingState; expiresAt: Date };

// A sending past its end is expired before the sweep has written it.
export const stateAt = (sending: Dated, now: Date): SendingState =>
  LIVE.includes(sending.state) && sending.expiresAt <= now
    ? "expired"
    : sending.state;

export const isOpen = (sending: Dated, now: Date) =>
  LIVE.includes(stateAt(sending, now));

// The stored sendings `stateAt` would answer `state` for.
export function stateFilter(state: SendingState, now: Date) {
  if (state === "expired") {
    return {
      $or: [{ state }, { state: { $in: LIVE }, expiresAt: { $lte: now } }],
    };
  }
  return LIVE.includes(state) ? { state, expiresAt: { $gt: now } } : { state };
}

// What a search looks into.
const SEARCHED = ["documentName", "signers.name", "signers.email"];

export interface SendingsMatch {
  state?: SendingState | null | undefined;
  templateId?: ObjectId | null | undefined;
  search?: string | null | undefined;
}

// The stored sendings a list or a count is about.
export const sendingsMatch = (
  { state, templateId, search }: SendingsMatch,
  now: Date,
) => ({
  ...(state && stateFilter(state, now)),
  ...(templateId && { templateId }),
  ...(search ? wordsFilter(search, SEARCHED) : null),
});

// The sender's message as it is stored: trimmed, null when there is none.
export const shapedMessage = (message: string | null | undefined) =>
  message?.replace(/\r\n?/g, "\n").trim() || null;

// A sending sent again: a new period, no link left but the next e-mail's.
export const again = (no: number, now: Date) => ({
  state: "sent" as const,
  linkHashes: [],
  mailNo: no,
  pendingMail: { no, kind: "invitation" as const },
  sentAt: now,
  expiresAt: endOf(now),
  openedAt: null,
  expiredAt: null,
  remindedAt: null,
  autoRemindedAt: null,
});

// When the server's own reminder is due: from three days before the end.
export const reminderThreshold = (now: Date) =>
  new Date(now.getTime() + REMINDER_DAYS * DAY);

export interface SignerInput {
  name: string;
  email: string;
  language?: string | null | undefined;
}

const EMAIL = z.email().max(254);

// Exactly one signer now; the name and the address are checked trimmed.
export function signerIssues(signers: readonly SignerInput[]): FieldIssue[] {
  const [signer, ...more] = signers;
  const code = "validation.errors.invalid";
  if (!signer || more.length > 0) return [{ path: "signers", code }];
  const issues: FieldIssue[] = [];
  if (!signer.name.trim()) issues.push({ path: "signers.0.name", code });
  if (!EMAIL.safeParse(signer.email.trim()).success) {
    issues.push({ path: "signers.0.email", code });
  }
  return issues;
}

export const shapedSigner = (
  signer: SignerInput,
  language: string,
): Signer => ({
  name: signer.name.trim(),
  email: signer.email.trim().toLowerCase(),
  language,
});
