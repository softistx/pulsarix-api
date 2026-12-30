import { fail } from "../../core/shared/errors";

export const billingDisabled = () =>
  fail("billing.errors.disabled", { status: 409 });

export const unknownBilledMember = () =>
  fail("billing.errors.unknown-member", {
    status: 422,
    field: "memberRates",
  });
