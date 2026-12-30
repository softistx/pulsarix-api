import { searchKey } from "@softistx/mongo/search";
import type { FieldIssue } from "../../../core/shared/errors";

export const MAX_CUSTOMER_NAME = 200;
export const MAX_CUSTOMER_ID = 100;

export interface Customer {
  // The invoicing app's id; null for a customer known by name only.
  id: string | null;
  name: string;
}

export interface CustomerInput {
  id?: string | null | undefined;
  name: string;
}

// The customer as stored: outer spaces off.
export const customerOf = (input: CustomerInput): Customer => ({
  id: input.id?.trim() || null,
  name: input.name.trim(),
});

export function customerIssues(
  path: string,
  input: CustomerInput,
): FieldIssue[] {
  const { id, name } = customerOf(input);
  const issues: FieldIssue[] = [];
  if (!name) {
    issues.push({ path: `${path}.name`, code: "validation.errors.required" });
  }
  if (name.length > MAX_CUSTOMER_NAME) {
    issues.push({
      path: `${path}.name`,
      code: "validation.errors.out-of-range",
    });
  }
  if (id && id.length > MAX_CUSTOMER_ID) {
    issues.push({ path: `${path}.id`, code: "validation.errors.out-of-range" });
  }
  return issues;
}

// What makes two projects' customers the same one: the id when there is one,
// else the name without case or accents. A customer with an id is never the
// same as one without.
export const customerKey = ({ id, name }: Customer): string =>
  id ? `id:${id}` : `name:${searchKey(name.trim())}`;

// Each customer once, in name order.
export function distinctCustomers(customers: readonly Customer[]): Customer[] {
  const found = new Map<string, Customer>();
  for (const { id, name } of customers) {
    const key = customerKey({ id, name });
    if (!found.has(key)) found.set(key, { id, name });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}
