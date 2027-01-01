import { invalid } from "../../core/shared/errors";
import { fieldNameTaken, optionNotFound, tooMany } from "./fields.errors";
import type { FieldKind } from "./fields.model";
import { type FieldsMongo, globalFields } from "./fields.reads";
import {
  foldedName,
  MAX_GLOBAL_FIELDS,
  MAX_OPTIONS,
  mergedOptions,
  mergedTexts,
  type OptionInput,
  optionIssues,
  type TextInput,
  textIssues,
} from "./fields.rules";

export interface CreateGlobalFieldInput {
  name: string;
  kind: FieldKind;
  options?: OptionInput[] | null;
  labels?: TextInput[] | null;
  helps?: TextInput[] | null;
}

// A new global field as it will be stored, or the refusals of what was given,
// each on the path `at` gives it. The name's is the input's own.
export function checkedGlobalField(
  input: CreateGlobalFieldInput,
  at: (path: string) => string = (path) => path,
) {
  const name = input.name.trim();
  const options = input.options ?? [];
  const issues = [
    ...optionIssues(input.kind, options),
    ...textIssues("labels", input.labels ?? []),
    ...textIssues("helps", input.helps ?? []),
  ].map((issue) => ({ ...issue, path: at(issue.path) }));
  if (!name) {
    issues.unshift({ path: "name", code: "validation.errors.required" });
  }
  if (issues.length > 0) throw invalid(issues);
  if (options.length > MAX_OPTIONS) throw tooMany("options", MAX_OPTIONS);
  const merged = mergedOptions([], options);
  if (!merged) throw optionNotFound();
  return {
    projectId: null,
    name,
    nameKey: foldedName(name),
    kind: input.kind,
    options: merged,
    types: [],
    order: 0,
    labels: mergedTexts([], input.labels ?? []),
    helps: mergedTexts([], input.helps ?? []),
  };
}

// Adds the field within the caller's transaction, which holds the fields lock.
export async function insertGlobalFieldIn(
  tx: FieldsMongo,
  row: ReturnType<typeof checkedGlobalField>,
) {
  const fields = await globalFields(tx);
  if (fields.filter((f) => !f.archivedAt).length >= MAX_GLOBAL_FIELDS) {
    throw tooMany("global", MAX_GLOBAL_FIELDS);
  }
  if (fields.some((f) => f.nameKey === row.nameKey)) {
    throw fieldNameTaken(row.name, "organisation");
  }
  return tx.db.customFields.create(row);
}
