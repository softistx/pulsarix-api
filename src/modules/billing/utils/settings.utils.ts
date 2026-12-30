import type { ProjectBillingDocument } from "../billing.model";
import { customerOf, isRounding } from "../rules";
import type {
  ProjectBillingView,
  UpdateProjectBillingInput,
} from "../services/settings.service";

export function projectSettingsView(
  projectId: string,
  found: ProjectBillingDocument | null | undefined,
): ProjectBillingView {
  return {
    projectId,
    billable: found?.billable ?? false,
    hourlyRate: found?.hourlyRate ?? null,
    memberRates: found?.memberRates ?? [],
    roundingMinutes: found?.roundingMinutes ?? 0,
    customer: found?.customer
      ? { id: found.customer.id, name: found.customer.name }
      : null,
  };
}

// The fields given, as stored: left out stays, null clears the rate.
export function projectSettingsChanges(input: UpdateProjectBillingInput) {
  const { billable, hourlyRate, memberRates, roundingMinutes, customer } =
    input;
  return {
    ...(typeof billable === "boolean" && { billable }),
    ...(hourlyRate !== undefined && { hourlyRate }),
    ...(memberRates && {
      memberRates: memberRates.map(({ accountId, rate }) => ({
        accountId,
        rate,
      })),
    }),
    ...(typeof roundingMinutes === "number" &&
      isRounding(roundingMinutes) && { roundingMinutes }),
    ...(customer !== undefined && {
      customer: customer && customerOf(customer),
    }),
  };
}
