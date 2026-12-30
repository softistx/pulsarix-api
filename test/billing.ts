import { toObjectId } from "@softistx/mongo";
import { tenancy } from "../src/config/db";
import type { BillingMongo } from "../src/modules/billing/billing.service";
import { tracked } from "./time-entries";

export const Organisation = `mutation($input: UpdateOrganisationInput!) {
  updateOrganisation(input: $input) { billing timeTracking }
}`;
export const Settings = `query { billingSettings { currency defaultHourlyRate } }`;
export const SetSettings = `mutation($input: UpdateBillingSettingsInput!) {
  updateBillingSettings(input: $input) { currency defaultHourlyRate }
}`;
export const projectFields = `billable hourlyRate memberRates { accountId rate } roundingMinutes`;
export const ProjectSettings = `query($projectId: ID!) {
  projectBillingSettings(projectId: $projectId) { ${projectFields} }
}`;
export const SetProject = `mutation($projectId: ID!, $input: UpdateProjectBillingSettingsInput!) {
  updateProjectBillingSettings(projectId: $projectId, input: $input) { ${projectFields} }
}`;
export const MakeProject = `mutation($input: CreateProjectInput!) {
  createProject(input: $input) { id }
}`;
export const MakeIssue = `mutation($input: CreateIssueInput!) {
  createIssue(input: $input) { id }
}`;

// An organisation that tracks time and, unless `on` is false, bills in euros.
export async function billed(on = true) {
  const base = await tracked();
  if (on) {
    await base.asOwner.call(Organisation, {
      input: { billing: true, currency: "EUR" },
    });
  }
  const db = async () =>
    (
      (await tenancy.databaseOf(
        base.organisation.id,
      )) as unknown as BillingMongo
    ).db as unknown as {
      timeEntries: {
        findById(id: unknown): Promise<{
          rate: number | null;
          rateCurrency: string | null;
        } | null>;
      };
    };
  const frozen = async (entry: { id: string }) => {
    const found = await (await db()).timeEntries.findById(toObjectId(entry.id));
    return [found?.rate, found?.rateCurrency];
  };
  const setProject = (projectId: string, input: Record<string, unknown>) =>
    base.asOwner.call(SetProject, { projectId, input });
  return { ...base, frozen, setProject };
}
