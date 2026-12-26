import type { ObjectId } from "mongodb";
import { type CustomFieldDocument, isChoice } from "../../fields/public";
import type { FormDefinition, FormField, FormMapping } from "../models";

// Which of a form's custom questions fill which of a project's fields.

export interface MappingInput {
  questionId: string;
  customFieldId: string;
  options?: { optionId: string; fieldOptionId: string }[] | null | undefined;
}

type MappedField = Pick<
  CustomFieldDocument,
  "_id" | "kind" | "options" | "archivedAt"
>;

// The questions of the definitions, in the order given: the published one
// first, so that a question is read as it is answered today.
export const questionsOf = (
  ...definitions: (FormDefinition | null | undefined)[]
) =>
  definitions.flatMap(
    (definition) => definition?.groups.flatMap(({ fields }) => fields) ?? [],
  );

const questionOf = (questions: readonly FormField[], id: string) =>
  questions.find((q) => q.id === id && q.source === "custom");

// A question answers a field of its own kind that can still be written; a
// person is never asked for.
const answers = (question: FormField, field: MappedField) =>
  !field.archivedAt && field.kind !== "person" && question.kind === field.kind;

// False once the question or the field is gone, or their kinds differ: the
// mapping then prefills nothing.
export function mappingHolds(
  mapping: FormMapping,
  questions: readonly FormField[],
  fields: readonly MappedField[],
) {
  const question = questionOf(questions, mapping.questionId);
  const field = fields.find((f) => f._id.equals(mapping.customFieldId));
  return !!question && !!field && answers(question, field);
}

function pairsOf(
  question: FormField,
  field: MappedField,
  given: NonNullable<MappingInput["options"]>,
): FormMapping["options"] | null {
  const byHex = new Map<string, ObjectId>(
    field.options.map((o) => [o.id.toHexString(), o.id]),
  );
  const offered = new Set(question.options.map((o) => o.id));
  const seen = new Set<string>();
  const pairs: FormMapping["options"] = [];
  for (const { optionId, fieldOptionId } of given) {
    const target = byHex.get(fieldOptionId.toLowerCase());
    if (!target || !offered.has(optionId) || seen.has(optionId)) return null;
    seen.add(optionId);
    pairs.push({ optionId, fieldOptionId: target });
  }
  return isChoice(field.kind) || pairs.length === 0 ? pairs : null;
}

// The mappings to store, or every wrong one at once. A question and a field
// are mapped once each.
export function mappingsOf(
  given: readonly MappingInput[],
  questions: readonly FormField[],
  fields: readonly MappedField[],
) {
  const issues: { path: string; code: "forms.errors.invalid-mapping" }[] = [];
  const used = new Set<string>();
  const mappings: FormMapping[] = [];
  for (const [index, one] of given.entries()) {
    const wrong = (name: string) =>
      issues.push({
        path: `mappings.${index}.${name}`,
        code: "forms.errors.invalid-mapping",
      });
    const question = questionOf(questions, one.questionId);
    const field = fields.find(
      (f) => f._id.toHexString() === one.customFieldId.toLowerCase(),
    );
    if (!question || used.has(question.id)) wrong("questionId");
    else if (!field || used.has(field._id.toHexString())) {
      wrong("customFieldId");
    } else if (!answers(question, field)) wrong("customFieldId");
    else {
      const options = pairsOf(question, field, one.options ?? []);
      if (!options) wrong("options");
      else {
        used.add(question.id).add(field._id.toHexString());
        mappings.push({
          questionId: question.id,
          customFieldId: field._id,
          options,
        });
      }
    }
  }
  return { mappings, issues };
}
