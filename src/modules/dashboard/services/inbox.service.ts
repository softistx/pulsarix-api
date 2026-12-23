import { invalid } from "../../../core/shared/errors";

export const DEFAULT_LATEST = 5;
const MAX_LATEST = 20;

// The viewer's notices, as the notifications module reads them.
export interface Inbox {
  latest(limit: number): Promise<{ unread: number; latest: unknown[] }>;
}

// The viewer's unread count and their newest unread notices (the newest of all
// when none is unread).
export function inboxOf(inbox: Inbox, latest: number) {
  if (!Number.isInteger(latest) || latest < 1 || latest > MAX_LATEST) {
    throw invalid([{ path: "latest", code: "validation.errors.out-of-range" }]);
  }
  return inbox.latest(latest);
}
