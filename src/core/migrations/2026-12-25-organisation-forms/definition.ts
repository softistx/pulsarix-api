import { type Document, ObjectId } from "mongodb";

// The old definition of a form, read as plain documents: a custom question
// pointed to a project field, or described the one to create.

const isUsable = (field: Document | undefined) =>
  field !== undefined &&
  (field["archivedAt"] ?? null) === null &&
  field["kind"] !== "person";

const optionsOf = (field: Document) =>
  (field["options"] ?? []).map((option: Document) => ({
    id: String(option["id"]),
    label: option["label"],
    colour: option["colour"],
  }));

export type ProjectFields = Map<string, Document>;

// What a question of a version takes: the project field's kind and options as
// they stand, or none when the field can no longer be asked.
export function ofVersion(question: Document, fields: ProjectFields) {
  const field = fields.get(question["customFieldId"] ?? "");
  if (!field || !isUsable(field)) return { kind: null, options: [] };
  return { kind: field["kind"], options: optionsOf(field) };
}

// A draft's question keeps a kind even when its field is gone, so that it can
// still be edited and published.
export function ofDraft(question: Document, fields: ProjectFields) {
  const field = fields.get(question["customFieldId"] ?? "");
  const known = field ?? question["customField"] ?? question["newField"];
  const kind = known?.["kind"] ?? "text";
  if (kind === "person") return { kind: "text", options: [] };
  return { kind, options: known ? optionsOf(known) : [] };
}

export function converted(
  definition: Document,
  contentOf: (question: Document) => Document,
): Document {
  const groups = (definition["groups"] ?? []).map((group: Document) => ({
    ...group,
    fields: (group["fields"] ?? []).map((question: Document) => {
      const { customFieldId, newField, customField, ...kept } = question;
      const content =
        question["source"] === "custom"
          ? contentOf(question)
          : { kind: null, options: [] };
      return { ...kept, ...content };
    }),
  }));
  return { ...definition, groups };
}

// One mapping per question and per field, to the fields that can still be
// filled; a choice's options stand for themselves.
export function mappingsOf(
  definitions: readonly Document[],
  fields: ProjectFields,
): Document[] {
  const questions = new Set<string>();
  const taken = new Set<string>();
  const mappings: Document[] = [];
  const all = definitions.flatMap((definition) =>
    (definition["groups"] ?? []).flatMap((g: Document) => g["fields"] ?? []),
  );
  for (const question of all) {
    const id = question["customFieldId"] ?? "";
    const field = fields.get(id);
    if (!field || !isUsable(field)) continue;
    if (questions.has(question["id"]) || taken.has(id)) continue;
    questions.add(question["id"]);
    taken.add(id);
    mappings.push({
      questionId: question["id"],
      customFieldId: field["_id"],
      options: optionsOf(field).map((option: { id: string }) => ({
        optionId: option.id,
        fieldOptionId: new ObjectId(option.id),
      })),
    });
  }
  return mappings;
}
