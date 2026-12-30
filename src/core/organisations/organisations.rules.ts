import type { UpdateOrganisationInput } from "@/generated/graphql/resolvers";
import { type FieldIssue, required } from "../shared/errors";
import {
  type OrganisationDocument,
  organisationIcon,
  timeZone,
} from "./organisations.model";

export interface OrganisationChanges {
  name?: string;
  timeZone?: string;
  timeTracking?: boolean;
  logoKey?: string | null;
  iconName?: string | null;
}

// Setting one mark drops the other; null removes, a field left out stays.
function markChanges({ logoKey, iconName }: UpdateOrganisationInput) {
  const changes: OrganisationChanges = {};
  if (logoKey !== undefined) changes.logoKey = logoKey;
  if (iconName !== undefined) changes.iconName = iconName;
  if (typeof logoKey === "string") changes.iconName = null;
  if (typeof iconName === "string") changes.logoKey = null;
  return changes;
}

// What `updateOrganisation` asks to change, and what is wrong with it.
export function organisationChanges(input: UpdateOrganisationInput) {
  const issues: FieldIssue[] = required(input, [
    "name",
    "timeZone",
    "timeTracking",
  ]);
  const name = input.name?.trim();
  const zone = input.timeZone?.trim();
  if (name === "")
    issues.push({ path: "name", code: "validation.errors.required" });
  if (zone !== undefined && !timeZone.safeParse(zone).success) {
    issues.push({ path: "timeZone", code: "validation.errors.invalid" });
  }
  const { iconName } = input;
  if (
    typeof iconName === "string" &&
    !organisationIcon.safeParse(iconName).success
  ) {
    issues.push({ path: "iconName", code: "validation.errors.invalid" });
  }
  const changes: OrganisationChanges = {
    ...(name && { name }),
    ...(zone && { timeZone: zone }),
    ...markChanges(input),
    ...(typeof input.timeTracking === "boolean" && {
      timeTracking: input.timeTracking,
    }),
  };
  const bothMarks =
    typeof input.logoKey === "string" && typeof iconName === "string";
  return { changes, issues, bothMarks };
}

// The logo the changes leave behind, to remove from the bucket.
export function replacedLogo(
  before: Pick<OrganisationDocument, "logoKey">,
  changes: OrganisationChanges,
) {
  if (changes.logoKey === undefined) return null;
  return changes.logoKey === before.logoKey ? null : (before.logoKey ?? null);
}
