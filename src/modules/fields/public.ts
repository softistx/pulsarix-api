// What other modules may import from fields.

export type { FieldsMongo } from "./fields.create";
// For a module that creates fields inside its own transaction (forms).
export {
  createFieldIn,
  type NewFieldRow,
  projectFields,
} from "./fields.create";
export {
  fieldArchived,
  fieldNotFound,
  fieldPersonNotMember,
  fieldTypeNotAllowed,
  fieldValueInvalid,
  optionNotFound,
} from "./fields.errors";
export type {
  CustomFieldDocument,
  FieldKind,
  FieldOption,
} from "./fields.model";
export { fieldKind } from "./fields.model";
export {
  foldedName,
  MAX_FIELDS,
  mergedOptions,
  optionIssues,
} from "./fields.rules";
export {
  appliesTo,
  type FieldValue,
  type FieldValues,
  isChoice,
  MAX_TEXT,
  memberOf,
  parsedValue,
  readableValue,
  type ShownValue,
  shownValues,
  type ValueInput,
} from "./fields.values.rules";
