import type { ModuleMongo } from "../../../config/db";
import { invalid, required } from "../../../core/shared/errors";
import { idOrInvalid } from "../../../core/shared/ids";
import {
  lockWritableProject,
  projectExists,
  projectNotFound,
} from "../../projects/public";
import { unknownBilledMember } from "../billing.errors";
import {
  type Customer,
  type CustomerInput,
  customerIssues,
  isRounding,
  type MemberRate,
  memberRateIssues,
  type RoundingMinutes,
  rateIssues,
} from "../rules";
import { projectSettingsChanges, projectSettingsView } from "../utils";

export type BillingMongo = ModuleMongo<"billing">;

export interface UpdateProjectBillingInput {
  billable?: boolean | null | undefined;
  hourlyRate?: number | null | undefined;
  memberRates?: MemberRate[] | null | undefined;
  roundingMinutes?: number | null | undefined;
  customer?: CustomerInput | null | undefined;
}

export interface ProjectBillingView {
  projectId: string;
  billable: boolean;
  hourlyRate: number | null;
  memberRates: MemberRate[];
  roundingMinutes: RoundingMinutes;
  customer: Customer | null;
}

// The billing rates of an organisation and of its projects.
export class BillingService {
  constructor(
    private readonly mongo: BillingMongo,
    private readonly isMember: (accountId: string) => Promise<boolean>,
  ) {}

  async defaultHourlyRate(): Promise<number | null> {
    const found = await this.mongo.db.billingSettings.findById("main");
    return found?.defaultHourlyRate ?? null;
  }

  // Null clears the rate.
  async setDefaultHourlyRate(rate: number | null): Promise<void> {
    const issues = rate === null ? [] : rateIssues("defaultHourlyRate", rate);
    if (issues.length > 0) throw invalid(issues);
    const { billingSettings } = this.mongo.db;
    if (await billingSettings.exists({ _id: "main" })) {
      await billingSettings.update("main", { defaultHourlyRate: rate });
      return;
    }
    await billingSettings.create({ _id: "main", defaultHourlyRate: rate });
  }

  async project(projectId: string): Promise<ProjectBillingView> {
    const id = idOrInvalid(projectId, "projectId");
    if (!(await projectExists(this.mongo, id))) throw projectNotFound();
    const found = await this.mongo.db.projectBilling.findFirst({
      projectId: id,
    });
    return projectSettingsView(id.toHexString(), found);
  }

  async updateProject(
    projectId: string,
    input: UpdateProjectBillingInput,
  ): Promise<ProjectBillingView> {
    const id = idOrInvalid(projectId, "projectId");
    this.assertProjectInput(input);
    return this.mongo.transaction(async (tx) => {
      const db = (tx as BillingMongo).db;
      await lockWritableProject(tx as BillingMongo, id);
      const found = await db.projectBilling.findFirst({ projectId: id });
      await this.assertMembers(input.memberRates, found?.memberRates ?? []);
      const changes = projectSettingsChanges(input);
      const saved = found
        ? await db.projectBilling.update(found._id, changes)
        : await db.projectBilling.create({ projectId: id, ...changes });
      return projectSettingsView(id.toHexString(), saved);
    });
  }

  private assertProjectInput(input: UpdateProjectBillingInput) {
    const issues = required(input, [
      "billable",
      "memberRates",
      "roundingMinutes",
    ]);
    const { hourlyRate, memberRates, roundingMinutes, customer } = input;
    if (customer) issues.push(...customerIssues("customer", customer));
    if (typeof hourlyRate === "number") {
      issues.push(...rateIssues("hourlyRate", hourlyRate));
    }
    if (memberRates) issues.push(...memberRateIssues(memberRates));
    if (typeof roundingMinutes === "number" && !isRounding(roundingMinutes)) {
      issues.push({
        path: "roundingMinutes",
        code: "validation.errors.invalid",
      });
    }
    if (issues.length > 0) throw invalid(issues);
  }

  // Someone added must be a member; a rate kept for someone who has left stays.
  private async assertMembers(
    rates: MemberRate[] | null | undefined,
    kept: MemberRate[],
  ) {
    const known = new Set(kept.map((entry) => entry.accountId));
    const added = (rates ?? []).filter((entry) => !known.has(entry.accountId));
    const members = await Promise.all(
      added.map((entry) => this.isMember(entry.accountId)),
    );
    if (members.includes(false)) throw unknownBilledMember();
  }
}
