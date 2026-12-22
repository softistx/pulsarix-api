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
import { type IssueDocument, typeOf } from "../issues.model";
import type { FieldValueInput, IsMember, IssuesMongo } from "../issues.types";
import { invalidField } from "../issues.validation";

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
export async function fieldWrites(
  mongo: IssuesMongo,
  projectId: ObjectId,
  inputs: readonly FieldValueInput[],
  isMember: IsMember,
): Promise<FieldWrite[]> {
  if (inputs.length === 0) return [];
  const ids = inputs.map((input) => input.fieldId.toLowerCase());
  if (new Set(ids).size !== ids.length) {
    throw invalid([invalidField("fields")]);
  }
  const fields = await mongo.db.customFields.findMany({
    filter: { projectId },
  });
  const byId = new Map(fields.map((field) => [field._id.toHexString(), field]));
  const writes: FieldWrite[] = [];
  for (const input of inputs) {
    const field = byId.get(input.fieldId.toLowerCase());
    writes.push(await checkedWrite(field, input, isMember));
  }
  return writes;
}

// The issue's values once written, and what changed, each change named
// `fields.<fieldId>`. A value may not be set on a type the field does not apply
// to; clearing always may.
export function applyFields(
  issue: IssueDocument,
  writes: readonly FieldWrite[],
): { fieldValues: FieldValues; changes: FieldChange[] } {
  const fieldValues: FieldValues = { ...issue.fieldValues };
  const changes: FieldChange[] = [];
  for (const { field, value } of writes) {
    if (value !== null && !appliesTo(field, typeOf(issue))) {
      throw fieldTypeNotAllowed();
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
