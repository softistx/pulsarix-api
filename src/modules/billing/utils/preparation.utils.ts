import { toObjectId } from "@softistx/mongo";
import type { ObjectId } from "mongodb";
import type { ProjectBillingDocument } from "../billing.model";
import type { BillableEntry } from "../billing.registry";
import {
  customerKey,
  isTicketBillable,
  type PricedEntry,
  type RoundingMinutes,
  resolveRate,
} from "../rules";
import type { Preparation } from "../services/preparation.service";

// The settings of the projects of one customer.
export const projectsByCustomer = (
  settings: readonly ProjectBillingDocument[],
  key: string,
) =>
  settings.filter(
    (project) => project.customer && customerKey(project.customer) === key,
  );

export function roundingIn(projects: readonly ProjectBillingDocument[]) {
  const found = new Map(
    projects.map((project) => [
      project.projectId.toHexString(),
      project.roundingMinutes,
    ]),
  );
  return (projectId: string): RoundingMinutes => found.get(projectId) ?? 0;
}

// The entries whose ticket is billable as labels and project stand now, each
// at its frozen rate or, with none, the one in force.
export function billableEntries(
  entries: readonly BillableEntry[],
  known: {
    issues: readonly { id: string; labelIds: ObjectId[] }[];
    labels: readonly { id: string; billable?: boolean | null | undefined }[];
    projects: readonly ProjectBillingDocument[];
    defaultRate: number | null;
  },
): PricedEntry[] {
  const labels = new Map(known.labels.map((label) => [label.id, label]));
  const issues = new Map(known.issues.map((issue) => [issue.id, issue]));
  const projects = new Map(
    known.projects.map((found) => [found.projectId.toHexString(), found]),
  );
  return entries.flatMap((entry) => {
    const issue = issues.get(entry.issueId.toHexString());
    const project = projects.get(entry.projectId.toHexString());
    if (!issue || !project) return [];
    const carried = issue.labelIds.flatMap(
      (id) => labels.get(id.toHexString()) ?? [],
    );
    if (!isTicketBillable(carried, project)) return [];
    return {
      id: entry._id.toHexString(),
      issueId: issue.id,
      projectId: project.projectId.toHexString(),
      seconds: entry.durationSeconds,
      rate:
        entry.rate ?? resolveRate(entry.accountId, project, known.defaultRate),
    };
  });
}

// Lines with what names them, in project then ticket order, the higher rate
// first.
export function namedLines<
  Line extends { issueId: string; projectId: string; rate?: number },
>(
  lines: readonly Line[],
  issues: readonly { id: string; key: string; title: string }[],
  projects: readonly { id: string; key: string; name: string }[],
) {
  const byIssue = new Map(issues.map((issue) => [issue.id, issue]));
  const byProject = new Map(projects.map((project) => [project.id, project]));
  const order = new Intl.Collator("en", { numeric: true });
  return lines
    .map((line) => ({
      ...line,
      issueKey: byIssue.get(line.issueId)?.key ?? "",
      title: byIssue.get(line.issueId)?.title ?? "",
      projectKey: byProject.get(line.projectId)?.key ?? "",
      projectName: byProject.get(line.projectId)?.name ?? "",
    }))
    .sort(
      (a, b) =>
        order.compare(a.issueKey, b.issueKey) || (b.rate ?? 0) - (a.rate ?? 0),
    );
}

// The document of a billing marked invoiced.
export function billingValues(found: Preparation, by: string, at: Date) {
  const { customer, customerKey, from, to, currency, entryIds } = found;
  const { seconds, billedSeconds, amount } = found;
  return {
    mode: "statement" as const,
    state: "invoiced" as const,
    customer,
    customerKey,
    from,
    to,
    currency,
    lines: found.lines.map((line) => ({
      ...line,
      issueId: toObjectId(line.issueId),
      projectId: toObjectId(line.projectId),
    })),
    seconds,
    billedSeconds,
    amount,
    entryIds,
    invoicedBy: by,
    invoicedAt: at,
  };
}
