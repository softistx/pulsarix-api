import type { ObjectId } from "mongodb";
import type { FieldChange } from "../../../core/shared/changes";
import { invalid } from "../../../core/shared/errors";
import {
  appliesTo,
  type CustomFieldDocument,
  type FieldValue,
  type FieldValues,
  fieldArchived,
  fieldNotFound,
  fieldPersonNotMember,
  fieldTypeNotAllowed,
  fieldValueInvalid,
  optionNotFound,
  parsedValue,
  readableValue,
} from "../../fields/public";
import { type IssueDocument, type IssueType, typeOf } from "../issues.model";
import type { FieldValueInput, IsMember, IssuesMongo } from "../issues.types";
import { invalidField } from "../issues.validation";
import { refusedAt } from "../utils/refusal.utils";

// One checked value to write: null clears.
export interface FieldWrite {
  field: CustomFieldDocument;
  value: FieldValue | null;
}

async function checkedWrite(
  field: CustomFieldDocument | undefined,
  input: FieldValueInput,
  isMember: IsMember,
): Promise<FieldWrite> {
  if (!field) throw fieldNotFound();
  if (field.archivedAt) throw fieldArchived();
  const parsed = parsedValue(field, input.value);
  if ("problem" in parsed) {
    throw parsed.problem === "option-not-found"
      ? optionNotFound()
      : fieldValueInvalid();
  }
  const { value } = parsed;
  if (field.kind === "person" && value !== null) {
    if (!(await isMember(value as string))) throw fieldPersonNotMember();
  }
  return { field, value };
}

// The writes `inputs` ask of the fields of a project, all checked but the type
// restriction, which depends on the issue (`applyFields`). Each field once.
// With `path` (the inputs' own), a refusal names the input it is about.
export async function fieldWrites(
  mongo: IssuesMongo,
  projectId: ObjectId,
  inputs: readonly FieldValueInput[],
  isMember: IsMember,
  path?: string,
): Promise<FieldWrite[]> {
  if (inputs.length === 0) return [];
  const ids = inputs.map((input) => input.fieldId.toLowerCase());
  if (new Set(ids).size !== ids.length) {
    throw invalid([invalidField(path ?? "fields")]);
  }
  const fields = await mongo.db.customFields.findMany({
    filter: { projectId },
  });
  const byId = new Map(fields.map((field) => [field._id.toHexString(), field]));
  const writes: FieldWrite[] = [];
  for (const [index, input] of inputs.entries()) {
    const field = byId.get(input.fieldId.toLowerCase());
    try {
      writes.push(await checkedWrite(field, input, isMember));
    } catch (error) {
      throw refusedAt(error, path && `${path}.${index}`);
    }
  }
  return writes;
}

// The issue's values once written, and what changed, each change named
// `fields.<fieldId>`. A value may not be set on a type the field does not apply
// to; clearing always may.
export function applyFields(
  issue: Pick<IssueDocument, "type" | "fieldValues">,
  writes: readonly FieldWrite[],
  path?: string,
): { fieldValues: FieldValues; changes: FieldChange[] } {
  const fieldValues: FieldValues = { ...issue.fieldValues };
  const changes: FieldChange[] = [];
  for (const [index, { field, value }] of writes.entries()) {
    if (value !== null && !appliesTo(field, typeOf(issue))) {
      throw refusedAt(fieldTypeNotAllowed(), path && `${path}.${index}`);
    }
    const id = field._id.toHexString();
    const before = fieldValues[id] ?? null;
    if (JSON.stringify(before) === JSON.stringify(value)) continue;
    if (value === null) delete fieldValues[id];
    else fieldValues[id] = value;
    changes.push({
      field: `fields.${id}`,
      from: readableValue(field, before),
      to: readableValue(field, value),
    });
  }
  return { fieldValues, changes };
}

// The values of a new issue of `type`, checked and written as `setIssueFields`
// does; `changes` is empty when `inputs` sets nothing.
export async function creationValues(
  mongo: IssuesMongo,
  projectId: ObjectId,
  type: IssueType,
  inputs: readonly FieldValueInput[],
  isMember: IsMember,
  path: string,
) {
  const writes = await fieldWrites(mongo, projectId, inputs, isMember, path);
  return applyFields({ type, fieldValues: {} }, writes, path);
}
