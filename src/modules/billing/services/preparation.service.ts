import { toObjectId } from "@softistx/mongo";
import type { ObjectId } from "mongodb";
import { invalid } from "../../../core/shared/errors";
import { idOrInvalid } from "../../../core/shared/ids";
import { issuesByIds } from "../../issues/public";
import { billingTooLarge } from "../billing.errors";
import { type BillableEntry, billableTime } from "../billing.registry";
import {
  billingLines,
  type Customer,
  type CustomerInput,
  customerIssues,
  customerKey,
  customerOf,
  distinctCustomers,
  fingerprintOf,
  MAX_EXCLUDED,
  MAX_SCANNED_ENTRIES,
  periodIssues,
  tooLarge,
  totalsOf,
} from "../rules";
import {
  billableEntries,
  namedLines,
  projectsByCustomer,
  roundingIn,
} from "../utils";
import type { BillingMongo } from "./settings.service";

export interface PreparationInput {
  customer: CustomerInput;
  from: string;
  to: string;
  excludedIssueIds?: string[] | null | undefined;
}

export type Preparation = Awaited<ReturnType<PreparationService["prepare"]>>;

// What a customer would be billed for a period. It writes nothing.
export class PreparationService {
  constructor(
    private readonly mongo: BillingMongo,
    private readonly currency: string,
  ) {}

  async customers(): Promise<Customer[]> {
    const found = await this.mongo.db.projectBilling.findMany({
      filter: { customer: { $ne: null } },
    });
    return distinctCustomers(
      found.flatMap((project) => (project.customer ? [project.customer] : [])),
    );
  }

  // `mongo` is the transaction's when what it answers is about to be billed.
  async prepare(input: PreparationInput, mongo: BillingMongo = this.mongo) {
    const excluded = this.checked(input);
    const customer = customerOf(input.customer);
    const settings = await mongo.db.projectBilling.findMany({
      filter: { customer: { $ne: null } },
    });
    const projects = projectsByCustomer(settings, customerKey(customer));
    const entries = await this.entries(mongo, input, {
      projectIds: projects.map((project) => project.projectId),
      excluded,
    });
    const roundingOf = roundingIn(projects);
    const { priced, issues, names } = await this.price(
      mongo,
      entries,
      projects,
    );
    const { lines, unpriced } = billingLines(priced, roundingOf);
    if (tooLarge(priced.length, lines.length + unpriced.length)) {
      throw billingTooLarge();
    }
    return {
      customer,
      customerKey: customerKey(customer),
      from: input.from,
      to: input.to,
      currency: this.currency,
      lines: namedLines(lines, issues, names),
      unpriced: namedLines(unpriced, issues, names),
      ...totalsOf(lines),
      fingerprint: fingerprintOf(this.currency, priced, roundingOf),
      entryIds: priced.map((entry) => toObjectId(entry.id)),
    };
  }

  private checked(input: PreparationInput): ObjectId[] {
    const excluded = input.excludedIssueIds ?? [];
    const issues = [
      ...customerIssues("input.customer", input.customer),
      ...periodIssues(input.from, input.to),
    ];
    if (excluded.length > MAX_EXCLUDED) {
      issues.push({
        path: "excludedIssueIds",
        code: "validation.errors.out-of-range",
      });
    }
    if (issues.length > 0) throw invalid(issues);
    return excluded.map((id, at) => idOrInvalid(id, `excludedIssueIds.${at}`));
  }

  private async entries(
    mongo: BillingMongo,
    { from, to }: PreparationInput,
    scope: { projectIds: ObjectId[]; excluded: ObjectId[] },
  ): Promise<BillableEntry[]> {
    if (scope.projectIds.length === 0) return [];
    const found = await billableTime().unbilled(mongo, {
      projectIds: scope.projectIds,
      from,
      to,
      excludedIssueIds: scope.excluded,
      limit: MAX_SCANNED_ENTRIES + 1,
    });
    if (found.length > MAX_SCANNED_ENTRIES) throw billingTooLarge();
    return found;
  }

  // The entries of billable tickets, each with its frozen rate or, with none,
  // the one in force now.
  private async price(
    mongo: BillingMongo,
    entries: BillableEntry[],
    projects: ReturnType<typeof projectsByCustomer>,
  ) {
    const ids = new Map(
      entries.map((entry) => [entry.issueId.toHexString(), entry.issueId]),
    );
    const projectIds = projects.map((project) => project.projectId);
    // One after the other: marking runs this in its transaction, and the driver
    // does not support parallel operations there.
    const issues = await issuesByIds(mongo as never, [...ids.values()]);
    const labels = await mongo.db.labels.findMany({
      filter: { projectId: { $in: projectIds } },
    });
    const names = await mongo.db.projects.findMany({
      filter: { _id: { $in: projectIds } },
    });
    const settings = await mongo.db.billingSettings.findById("main");
    const priced = billableEntries(entries, {
      issues,
      labels,
      projects,
      defaultRate: settings?.defaultHourlyRate ?? null,
    });
    return { priced, issues, names };
  }
}
