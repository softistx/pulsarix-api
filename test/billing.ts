import { toObjectId } from "@softistx/mongo";
import { tenancy } from "../src/config/db";
import type { BillingMongo } from "../src/modules/billing/services/settings.service";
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

const lineFields = `issueId issueKey title projectId projectKey projectName seconds billedSeconds rate amount`;
export const Customers = `query { billingCustomers { id name } }`;
export const Preview = `query($input: BillingPreparationInput!) {
  billingPreview(input: $input) {
    customer { id name } currency seconds billedSeconds amount fingerprint
    lines { ${lineFields} }
    unpriced { issueId issueKey seconds }
    statement { fileName content }
  }
}`;
const billingFields = `id mode state customer { id name } from to currency
  seconds billedSeconds amount invoicedBy invoicedAt releasedBy releasedAt
  lines { ${lineFields} }`;
export const MarkInvoiced = `mutation($input: BillingPreparationInput!, $fingerprint: String!) {
  markAsInvoiced(input: $input, fingerprint: $fingerprint) { ${billingFields} }
}`;
export const Release = `mutation($id: ID!) { releaseBilling(id: $id) { ${billingFields} } }`;
export const Billings = `query($filter: BillingFilter, $first: Int, $after: String) {
  billings(filter: $filter, first: $first, after: $after) {
    nodes { id state } endCursor hasNextPage
  }
}`;
export const Billing = `query($id: ID!) { billing(id: $id) { ${billingFields} statement { content } } }`;
export const Billed = `query { timeEntries { nodes { id billed } } }`;

export interface Line {
  issueId: string;
  issueKey: string;
  seconds: number;
  billedSeconds: number;
  rate: number;
  amount: number;
}
export interface PreviewData {
  billingPreview: {
    seconds: number;
    billedSeconds: number;
    amount: number;
    fingerprint: string;
    lines: Line[];
    unpriced: { issueId: string; issueKey: string; seconds: number }[];
    statement: { fileName: string; content: string };
  };
}
export interface BillingData {
  id: string;
  state: string;
  amount: number;
  lines: Line[];
}

export const january = {
  customer: { name: "Acme" },
  from: "2026-01-01",
  to: "2026-01-31",
};

// A billed organisation whose project, at 60 an hour, is billed to Acme.
export async function billable(project: Record<string, unknown> = {}) {
  const base = await billed();
  await base.setProject(base.projectId, {
    customer: { name: "Acme" },
    billable: true,
    hourlyRate: 6000,
    ...project,
  });
  const logOn = (
    issueId: string,
    durationSeconds: number,
    date = "2026-01-05",
  ) => base.log(base.asMember, issueId, { date, durationSeconds });
  const preview = async (input: Record<string, unknown> = january) =>
    (await base.asOwner.call<PreviewData>(Preview, { input })).billingPreview;
  const invoice = async (input: Record<string, unknown> = january) => {
    const { fingerprint } = await preview(input);
    const data = await base.asOwner.call<{ markAsInvoiced: BillingData }>(
      MarkInvoiced,
      { input, fingerprint },
    );
    return data.markAsInvoiced;
  };
  const billedEntries = async () =>
    (
      await base.asOwner.call<{
        timeEntries: { nodes: { id: string; billed: boolean }[] };
      }>(Billed)
    ).timeEntries.nodes;
  return { ...base, logOn, preview, invoice, billedEntries };
}
