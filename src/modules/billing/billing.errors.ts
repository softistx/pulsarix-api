import { fail } from "../../core/shared/errors";

export const billingDisabled = () =>
  fail("billing.errors.disabled", { status: 409 });

export const unknownBilledMember = () =>
  fail("billing.errors.unknown-member", {
    status: 422,
    field: "memberRates",
  });

export const billingNotFound = () =>
  fail("billing.errors.not-found", { status: 404 });

// What would be billed is no longer what was confirmed.
export const billingChanged = () =>
  fail("billing.errors.changed", { status: 409 });

export const nothingToBill = () =>
  fail("billing.errors.nothing-to-bill", { status: 422 });

// Time with no rate is left out by the caller, never billed at 0.
export const unpricedTime = () =>
  fail("billing.errors.unpriced", { status: 422 });

export const billingTooLarge = () =>
  fail("billing.errors.too-large", { status: 422 });

export const billingAlreadyReleased = () =>
  fail("billing.errors.already-released", { status: 409 });
