import { toObjectId } from "@softistx/mongo";
import type { ObjectId } from "mongodb";
import { invalid } from "../../core/shared/errors";
import { idOrInvalid } from "../../core/shared/ids";
import {
  type CustomFieldDocument,
  fieldNotFound,
  fieldValueInvalid,
  isChoice,
  memberOf,
  optionNotFound,
} from "../fields/public";
import type { IssueType } from "./issues.model";
import type { IssuesMongo } from "./issues.types";

export type FieldFilterOp = "eq" | "in" | "gt" | "lt" | "empty";

export interface FieldFilterValue {
  text?: string | null;
  number?: number | null;
  date?: Date | null;
  optionIds?: string[] | null;
  personIds?: string[] | null;
}

export interface FieldFilter {
  fieldId: string;
  op: FieldFilterOp;
  value?: FieldFilterValue | null;
}

const listOps: readonly FieldFilterOp[] = ["eq", "in", "empty"];
const rangeOps: readonly FieldFilterOp[] = ["eq", "gt", "lt", "empty"];

// The operators that make sense for a kind.
const opsOf: Record<CustomFieldDocument["kind"], readonly FieldFilterOp[]> = {
  text: ["eq", "empty"],
  number: rangeOps,
  date: rangeOps,
  singleChoice: listOps,
  multiChoice: listOps,
  person: listOps,
};

export const valuePath = (field: CustomFieldDocument): string =>
  `fieldValues.${field._id.toHexString()}`;

// An issue stored before the types has none: it is a task (`null` matches it).
export const storedTypes = (types: readonly IssueType[]) =>
  types.includes("task") ? [...types, null] : [...types];

// The fields of a project by hex id.
async function fieldsOf(
  mongo: IssuesMongo,
  projectId: ObjectId,
): Promise<Map<string, CustomFieldDocument>> {
  const fields = await mongo.db.customFields.findMany({
    filter: { projectId },
  });
  return new Map(fields.map((field) => [field._id.toHexString(), field]));
}

function fieldOf(
  fields: ReadonlyMap<string, CustomFieldDocument>,
  id: string,
  path: string,
): CustomFieldDocument {
  const field = fields.get(toObjectId(idOrInvalid(id, path)).toHexString());
  if (!field) throw fieldNotFound();
  return field;
}

// The options or persons a filter names: at least one, exactly one for `eq`.
function chosen(field: CustomFieldDocument, filter: FieldFilter): string[] {
  const key = isChoice(field.kind) ? "optionIds" : "personIds";
  const given = filter.value?.[key];
  if (!given?.length || (filter.op === "eq" && given.length > 1)) {
    throw fieldValueInvalid();
  }
  if (key === "personIds") return given;
  const ids = given.map((id) => id.toLowerCase());
  const known = new Set(field.options.map((o) => o.id.toHexString()));
  if (!ids.every((id) => known.has(id))) throw optionNotFound();
  return ids;
}

// The one text, number or date a filter compares with.
function compared(field: CustomFieldDocument, filter: FieldFilter) {
  const value = filter.value?.[memberOf[field.kind] as "text"];
  if (value === null || value === undefined) throw fieldValueInvalid();
  return value;
}

function comparison(field: CustomFieldDocument, filter: FieldFilter) {
  if (isChoice(field.kind) || field.kind === "person") {
    return { $in: chosen(field, filter) };
  }
  const value = compared(field, filter);
  // A pattern, not `$eq`: the title sort's collation would loosen an equality,
  // and a filter must not depend on the sort.
  if (field.kind === "text") {
    return { $regex: new RegExp(`^${RegExp.escape(value as string)}$`) };
  }
  return { [`$${filter.op}`]: value };
}

// No value shown: none stored (only removed options count as none), or the
// field does not apply to the issue's type.
function emptyClause(field: CustomFieldDocument): Record<string, unknown> {
  const path = valuePath(field);
  const none = isChoice(field.kind)
    ? {
        [path]: { $not: { $in: field.options.map((o) => o.id.toHexString()) } },
      }
    : { [path]: null };
  if (field.types.length === 0) return none;
  return { $or: [none, { type: { $nin: storedTypes(field.types) } }] };
}

function clause(
  field: CustomFieldDocument,
  filter: FieldFilter,
): Record<string, unknown> {
  if (!opsOf[field.kind].includes(filter.op)) throw fieldValueInvalid();
  if (filter.op === "empty") {
    if (filter.value) throw fieldValueInvalid();
    return emptyClause(field);
  }
  return {
    [valuePath(field)]: comparison(field, filter),
    ...(field.types.length > 0 && {
      type: { $in: storedTypes(field.types) },
    }),
  };
}

// One clause per filter, all of which an issue must match.
function fieldClauses(
  fields: ReadonlyMap<string, CustomFieldDocument>,
  filters: readonly FieldFilter[],
): Record<string, unknown>[] {
  return filters.map((filter) =>
    clause(fieldOf(fields, filter.fieldId, "filter.fields"), filter),
  );
}

interface Listing {
  projectId: ObjectId;
  base: Record<string, unknown>;
  filters: readonly FieldFilter[];
  sort: { field: string; fieldId?: string | null };
}

// What custom fields add to a list: the filter with their clauses, and the
// field to sort by, if any.
export async function withFields(
  mongo: IssuesMongo,
  { projectId, base, filters, sort }: Listing,
) {
  const byField = sort.field === "customField";
  if (byField !== Boolean(sort.fieldId)) {
    throw invalid([
      { path: "sort.fieldId", code: "validation.errors.invalid" },
    ]);
  }
  if (filters.length === 0 && !byField) {
    return { filter: base, sortField: undefined };
  }
  const fields = await fieldsOf(mongo, projectId);
  const clauses = fieldClauses(fields, filters);
  return {
    filter: clauses.length > 0 ? { $and: [base, ...clauses] } : base,
    sortField: byField
      ? fieldOf(fields, sort.fieldId ?? "", "sort.fieldId")
      : undefined,
  };
}
