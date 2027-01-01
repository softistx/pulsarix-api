import type {
  CustomFieldDocument,
  CustomFieldUseDocument,
  FieldOption,
  ProjectField,
} from "./fields.model";

// `id` is a computed property of a document, which a spread leaves out.

export const ownField = (
  field: CustomFieldDocument,
  projectId: ProjectField["projectId"],
): ProjectField => ({ ...field, id: field.id, projectId, global: false });

export const usedField = (
  field: CustomFieldDocument,
  use: Pick<CustomFieldUseDocument, "projectId" | "types" | "order">,
): ProjectField => ({
  ...field,
  id: field.id,
  projectId: use.projectId,
  types: use.types,
  order: use.order,
  global: true,
});

export const shownOptions = (options: readonly FieldOption[]) =>
  options.map((option) => ({
    id: option.id.toHexString(),
    label: option.label,
    colour: option.colour,
  }));
