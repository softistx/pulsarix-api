import { type CustomFieldDocument, foldedName } from "../../fields/public";
import type {
  FormChoice,
  FormDefinition,
  FormField,
  FormGroup,
} from "../models";
import { textSlots } from "./paths.rules";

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

// The id a draft's option label takes once its project field exists: a new
// field's were given under the ids of the draft, matched by the option's name.
function optionId(
  field: FormField,
  project: CustomFieldDocument,
  id: string,
): string | undefined {
  const draft = field.newField?.options.find((option) => option.id === id);
  return project.options
    .find((o) =>
      draft
        ? foldedName(o.label) === foldedName(draft.label)
        : o.id.toHexString() === id,
    )
    ?.id.toHexString();
}

// The option labels under the project field's option ids. Those of an option
// that is gone are dropped.
const optionLabels = (
  field: FormField,
  project: CustomFieldDocument,
): FormChoice[] =>
  field.optionLabels.flatMap(({ id, labels }) => {
    const kept = optionId(field, project, id);
    return kept ? [{ id: kept, labels }] : [];
  });

// The text paths `bound` renames, so that what is stored by path follows.
export function optionRenames(
  definition: FormDefinition,
  fields: BoundFields,
): Map<string, string> {
  const renames = new Map<string, string>();
  for (const group of definition.groups) {
    for (const field of group.fields) {
      const project = fields.get(field.id);
      if (!project) continue;
      const at = `groups[#${group.id}].fields[#${field.id}].optionLabels`;
      for (const { id } of field.optionLabels) {
        const kept = optionId(field, project, id);
        if (kept) renames.set(`${at}[#${id}].labels`, `${at}[#${kept}].labels`);
      }
    }
  }
  return renames;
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

// The definition without the texts listed: a version's automatic ones, which
// are not the draft's to hold.
export function without(
  definition: FormDefinition,
  texts: { path: string; language: string }[],
): FormDefinition {
  const copy = structuredClone(definition);
  const gone = new Set(texts.map((t) => `${t.language} ${t.path}`));
  for (const slot of textSlots(copy)) {
    for (let at = slot.texts.length - 1; at >= 0; at--) {
      const language = slot.texts[at]?.language;
      if (gone.has(`${language} ${slot.path}`)) slot.texts.splice(at, 1);
    }
  }
  return copy;
}
