// What other modules may import from fields.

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
  ProjectField,
} from "./fields.model";
export { fieldKind } from "./fields.model";
// THE read of a project's fields, own and global: never read `customFields`
// from another module.
export {
  type FieldsMongo,
  fieldsOfProjects,
  projectFields,
} from "./fields.reads";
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
