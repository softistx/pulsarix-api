import { searchKey } from "@softistx/mongo/search";
import { ObjectId } from "mongodb";
import type { FieldIssue } from "../../core/shared/errors";
import { colour } from "../projects/public";
import type { FieldKind, FieldOption } from "./fields.model";

export const MAX_FIELDS = 50;
export const MAX_OPTIONS = 50;

export interface OptionInput {
  id?: string | null;
  label: string;
  colour: string;
}

const CHOICES: readonly FieldKind[] = ["singleChoice", "multiChoice"];

// A name or label as compared: without regard to case or accents.
export const foldedName = (name: string) => searchKey(name);

// What refuses one option: a blank or repeated label, a colour that is not
// `#rrggbb`, an id given twice.
function optionProblems(
  option: OptionInput,
  index: number,
  earlier: readonly OptionInput[],
): FieldIssue[] {
  const issues: FieldIssue[] = [];
  const label = foldedName(option.label);
  if (!label) {
    issues.push({
      path: `options.${index}.label`,
      code: "validation.errors.required",
    });
  } else if (earlier.some((other) => foldedName(other.label) === label)) {
    issues.push({
      path: `options.${index}.label`,
      code: "validation.errors.invalid",
    });
  }
  if (!colour.safeParse(option.colour).success) {
    issues.push({
      path: `options.${index}.colour`,
      code: "validation.errors.invalid",
    });
  }
  if (option.id && earlier.some((other) => other.id === option.id)) {
    issues.push({
      path: `options.${index}.id`,
      code: "validation.errors.invalid",
    });
  }
  return issues;
}

// A choice field needs at least one option; the other kinds take none.
export function optionIssues(
  kind: FieldKind,
  options: readonly OptionInput[],
): FieldIssue[] {
  if (!CHOICES.includes(kind)) {
    return options.length
      ? [{ path: "options", code: "validation.errors.invalid" }]
      : [];
  }
  if (options.length === 0) {
    return [{ path: "options", code: "validation.errors.required" }];
  }
  return options.flatMap((option, index) =>
    optionProblems(option, index, options.slice(0, index)),
  );
}

// The options to store, in the order given: one with an id keeps it, one
// without is new. `null` when an id is not one of the field's (`current`).
export function mergedOptions(
  current: readonly FieldOption[],
  inputs: readonly OptionInput[],
): FieldOption[] | null {
  const known = new Map(current.map((o) => [o.id.toHexString(), o.id]));
  const merged: FieldOption[] = [];
  for (const input of inputs) {
    const id = input.id ? known.get(input.id.toLowerCase()) : new ObjectId();
    if (!id) return null;
    merged.push({ id, label: input.label.trim(), colour: input.colour });
  }
  return merged;
}

interface Listed {
  order: number;
  nameKey: string;
  archivedAt?: Date | null | undefined;
}

// The fields as `Project.fields` lists them: the active ones by their order,
// then, when asked, the archived ones by name.
export function listed<F extends Listed>(
  fields: readonly F[],
  includeArchived: boolean,
): F[] {
  const active = fields
    .filter((f) => !f.archivedAt)
    .sort((a, b) => a.order - b.order);
  if (!includeArchived) return active;
  const archived = fields
    .filter((f) => f.archivedAt)
    .sort((a, b) => a.nameKey.localeCompare(b.nameKey));
  return [...active, ...archived];
}
