import type { FieldIssue } from "../../../core/shared/errors";

export const MAX_RATE = 1_000_000_000;
export const MAX_MEMBER_RATES = 200;
export const ROUNDING_MINUTES = [0, 6, 15, 30] as const;
export type RoundingMinutes = (typeof ROUNDING_MINUTES)[number];

export interface MemberRate {
  accountId: string;
  rate: number;
}

export const isRounding = (minutes: number): minutes is RoundingMinutes =>
  (ROUNDING_MINUTES as readonly number[]).includes(minutes);

export const rateIssues = (path: string, rate: number): FieldIssue[] =>
  rate < 0 || rate > MAX_RATE
    ? [{ path, code: "validation.errors.out-of-range" }]
    : [];

// What is wrong with a list of member rates: too long, a rate out of range, or
// an account given twice.
export function memberRateIssues(rates: MemberRate[]): FieldIssue[] {
  if (rates.length > MAX_MEMBER_RATES) {
    return [{ path: "memberRates", code: "validation.errors.out-of-range" }];
  }
  const seen = new Set<string>();
  return rates.flatMap(({ accountId, rate }, index) => {
    const issues = rateIssues(`memberRates.${index}.rate`, rate);
    if (seen.has(accountId)) {
      issues.push({
        path: `memberRates.${index}.accountId`,
        code: "validation.errors.invalid",
      });
    }
    seen.add(accountId);
    return issues;
  });
}

// The hourly rate of an entry: the member's on the project, else the
// project's, else the organisation's, else none. `accountId` is whose time it
// is, not who wrote it down.
export function resolveRate(
  accountId: string,
  project: {
    hourlyRate: number | null;
    memberRates: MemberRate[];
  } | null,
  organisationRate: number | null,
): number | null {
  const member = project?.memberRates.find(
    (entry) => entry.accountId === accountId,
  );
  return member?.rate ?? project?.hourlyRate ?? organisationRate;
}

// Whether a ticket's time is billed: any label that says no wins, else any
// label that says yes, else the project.
export function isTicketBillable(
  labels: { billable?: boolean | null | undefined }[],
  project: { billable: boolean },
): boolean {
  if (labels.some((label) => label.billable === false)) return false;
  return labels.some((label) => label.billable === true) || project.billable;
}
