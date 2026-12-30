import { fail } from "../shared/errors";

// An account owns at most 10 organisations (MAX_OWNED_ORGANISATIONS).
export const tooManyOrganisations = (max: number) =>
  fail("organisations.errors.too-many", { status: 409, params: { max } });

export const logoAndIcon = () =>
  fail("organisations.errors.logo-and-icon", { status: 400 });
export const logoNotFound = () =>
  fail("organisations.errors.logo-not-found", { status: 404 });
export const logoTooLarge = (maxBytes: number) =>
  fail("organisations.errors.logo-too-large", {
    status: 413,
    params: { maxBytes },
  });
export const logoUnsupportedType = (types: readonly string[]) =>
  fail("organisations.errors.logo-unsupported-type", {
    status: 415,
    params: { types: types.join(", ") },
  });
export const logoUnavailable = () =>
  fail("organisations.errors.logo-unavailable", { status: 503 });

export const billingNeedsTimeTracking = () =>
  fail("organisations.errors.billing-needs-time-tracking", { status: 409 });

export const billingNeedsCurrency = () =>
  fail("organisations.errors.billing-needs-currency", {
    status: 422,
    field: "currency",
  });

export const currencyIsLocked = () =>
  fail("organisations.errors.currency-locked", {
    status: 409,
    field: "currency",
  });
