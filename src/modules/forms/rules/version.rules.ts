import { type CustomFieldDocument, foldedName } from "../../fields/public";
import type {
  FormChoice,
  FormDefinition,
  FormField,
  FormGroup,
} from "../models";

// The two shapes a publication writes: the draft once its project fields
// exist, and the version that freezes them.

// The project field of each `custom` form field, by form field id.
export type BoundFields = ReadonlyMap<string, CustomFieldDocument>;

const eachField = (
  definition: FormDefinition,
  change: (field: FormField) => FormField,
): FormDefinition => ({
  ...definition,
  groups: definition.groups.map(
    (group): FormGroup => ({ ...group, fields: group.fields.map(change) }),
  ),
});

// The option labels under the project field's option ids. A new field's were
// given under the ids of the draft, matched by the option's name. Those of an
// option that is gone are dropped.
function optionLabels(
  field: FormField,
  project: CustomFieldDocument,
): FormChoice[] {
  const drafted = field.newField?.options ?? [];
  return field.optionLabels.flatMap(({ id, labels }) => {
    const draft = drafted.find((option) => option.id === id);
    const option = project.options.find((o) =>
      draft
        ? foldedName(o.label) === foldedName(draft.label)
        : o.id.toHexString() === id,
    );
    return option ? [{ id: option.id.toHexString(), labels }] : [];
  });
}

export const bound = (
  definition: FormDefinition,
  fields: BoundFields,
): FormDefinition =>
  eachField(definition, (field) => {
    const project = fields.get(field.id);
    if (!project) return field;
    return {
      ...field,
      customFieldId: project.id,
      newField: null,
      optionLabels: optionLabels(field, project),
    };
  });

export const frozen = (
  definition: FormDefinition,
  fields: BoundFields,
): FormDefinition =>
  eachField(definition, (field) => {
    const project = fields.get(field.id);
    if (!project) return field;
    return {
      ...field,
      customField: {
        name: project.name,
        kind: project.kind,
        options: project.options.map((option) => ({
          id: option.id.toHexString(),
          label: option.label,
          colour: option.colour,
        })),
      },
    };
  });

// A version's definition as a draft again.
export const thawed = (definition: FormDefinition): FormDefinition =>
  eachField(definition, (field) => ({ ...field, customField: null }));

export const differs = (draft: FormDefinition, published: FormDefinition) =>
  !Bun.deepEquals(draft, thawed(published));
