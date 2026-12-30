import { fail } from "../../core/shared/errors";

// The organisation has not turned time tracking on.
export const trackingDisabled = () =>
  fail("time-tracking.errors.disabled", { status: 409 });

// No such entry, or not one the viewer may see.
export const entryNotFound = () =>
  fail("time-tracking.errors.entry-not-found", { status: 404 });

export const futureDate = () =>
  fail("time-tracking.errors.future-date", { status: 400, field: "date" });

export const unknownMember = () =>
  fail("time-tracking.errors.unknown-member", {
    status: 422,
    field: "accountId",
  });

// The issue being deleted still holds time.
export const issueHoldsTime = () =>
  fail("time-tracking.errors.issue-holds-time", { status: 409 });

export const sameIssue = () =>
  fail("time-tracking.errors.same-issue", {
    status: 400,
    field: "toIssueId",
  });

export const staleEntry = () =>
  fail("time-tracking.errors.stale-version", { status: 409 });

// Another member's time takes `time:manage`.
export const notYourTime = () =>
  fail("auth.errors.forbidden", {
    status: 403,
    params: { permission: "time:manage" },
  });

export const noTimer = () =>
  fail("time-tracking.errors.no-timer", { status: 404 });

// The label filter matches more tickets than one query takes.
export const tooManyTickets = () =>
  fail("time-tracking.errors.too-many-tickets", { status: 409 });

// A billed entry neither changes, moves nor goes until its billing is
// released.
export const entryBilled = () =>
  fail("time-tracking.errors.entry-billed", { status: 409 });
