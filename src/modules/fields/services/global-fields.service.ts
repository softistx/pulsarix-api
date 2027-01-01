import type { ObjectId } from "mongodb";
import {
  type FieldIssue,
  invalid,
  required,
} from "../../../core/shared/errors";
import { idOrInvalid } from "../../../core/shared/ids";
import {
  fieldArchived,
  fieldNameTaken,
  fieldNotFound,
  optionNotFound,
  tooMany,
} from "../fields.errors";
import { lockUsingProjects, writingGlobal } from "../fields.lock";
import type { CustomFieldDocument, FieldKind } from "../fields.model";
import { renumber } from "../fields.order";
import { type FieldsMongo, globalFields, projectFields } from "../fields.reads";
import {
  checkedOptions,
  foldedName,
  MAX_GLOBAL_FIELDS,
  MAX_OPTIONS,
  mergedOptions,
  mergedTexts,
  type OptionInput,
  optionIssues,
  type TextInput,
  textIssues,
} from "../fields.rules";

export interface CreateGlobalFieldInput {
  name: string;
  kind: FieldKind;
  options?: OptionInput[] | null;
  labels?: TextInput[] | null;
  helps?: TextInput[] | null;
}

export type UpdateGlobalFieldInput = Partial<
  Record<"name", string | null> &
    Record<"options", OptionInput[] | null> &
    Record<"labels" | "helps", TextInput[] | null>
>;

const blankName: FieldIssue = {
  path: "name",
  code: "validation.errors.required",
};

const textsIssues = (input: UpdateGlobalFieldInput) => [
  ...textIssues("labels", input.labels ?? []),
  ...textIssues("helps", input.helps ?? []),
];

// The organisation's global fields. Every write is serialised on the fields
// lock, then on the locks of the projects it changes.
export class GlobalFieldsService {
  constructor(private readonly mongo: FieldsMongo) {}

  list(): Promise<CustomFieldDocument[]> {
    return globalFields(this.mongo);
  }

  async create(input: CreateGlobalFieldInput): Promise<CustomFieldDocument> {
    const name = input.name.trim();
    const options = input.options ?? [];
    const issues = [
      ...optionIssues(input.kind, options),
      ...textsIssues(input),
    ];
    if (!name) issues.unshift(blankName);
    if (issues.length > 0) throw invalid(issues);
    if (options.length > MAX_OPTIONS) throw tooMany("options", MAX_OPTIONS);
    const merged = mergedOptions([], options);
    if (!merged) throw optionNotFound();
    return writingGlobal(this.mongo, async (tx) => {
      const fields = await globalFields(tx);
      if (fields.filter((f) => !f.archivedAt).length >= MAX_GLOBAL_FIELDS) {
        throw tooMany("global", MAX_GLOBAL_FIELDS);
      }
      const nameKey = foldedName(name);
      if (fields.some((f) => f.nameKey === nameKey)) {
        throw fieldNameTaken(name, "organisation");
      }
      return tx.db.customFields.create({
        projectId: null,
        name,
        nameKey,
        kind: input.kind,
        options: merged,
        types: [],
        order: 0,
        labels: mergedTexts([], input.labels ?? []),
        helps: mergedTexts([], input.helps ?? []),
      });
    });
  }

  async update(
    id: string,
    input: UpdateGlobalFieldInput,
  ): Promise<CustomFieldDocument> {
    const issues = [
      ...required(input, ["name", "options", "labels", "helps"]),
      ...textsIssues(input),
    ];
    const name = input.name?.trim();
    if (name === "") issues.push(blankName);
    if (issues.length > 0) throw invalid(issues);
    const fieldId = idOrInvalid(id);
    return writingGlobal(this.mongo, async (tx) => {
      const fields = await globalFields(tx);
      const field = this.among(fields, fieldId);
      if (field.archivedAt) throw fieldArchived();
      const nameKey = name ? foldedName(name) : field.nameKey;
      if (name && nameKey !== field.nameKey) {
        await this.freeName(tx, fields, field, name);
      }
      return tx.db.customFields.update(field._id, {
        ...(name && { name, nameKey }),
        ...(input.options && {
          options: checkedOptions(field, input.options),
        }),
        ...(input.labels && {
          labels: mergedTexts(field.labels ?? [], input.labels),
        }),
        ...(input.helps && {
          helps: mergedTexts(field.helps ?? [], input.helps),
        }),
      });
    });
  }

  // Archives or brings back; a field already there is answered as it is. The
  // projects keep using it: their active fields are renumbered, a field brought
  // back coming last.
  async setArchived(
    id: string,
    archived: boolean,
  ): Promise<CustomFieldDocument> {
    const fieldId = idOrInvalid(id);
    return writingGlobal(this.mongo, async (tx) => {
      const fields = await globalFields(tx);
      const field = this.among(fields, fieldId);
      if (!!field.archivedAt === archived) return field;
      const active = fields.filter((f) => !f.archivedAt).length;
      if (!archived && active >= MAX_GLOBAL_FIELDS) {
        throw tooMany("global", MAX_GLOBAL_FIELDS);
      }
      const updated = await tx.db.customFields.update(field._id, {
        archivedAt: archived ? new Date() : null,
      });
      await this.replace(tx, field._id);
      return updated;
    });
  }

  private among(fields: CustomFieldDocument[], id: ObjectId) {
    const field = fields.find((f) => f._id.equals(id));
    if (!field) throw fieldNotFound();
    return field;
  }

  // Refuses a name another global field has, or another field of any project
  // using this one.
  private async freeName(
    tx: FieldsMongo,
    fields: CustomFieldDocument[],
    field: CustomFieldDocument,
    name: string,
  ) {
    const nameKey = foldedName(name);
    if (fields.some((f) => f.id !== field.id && f.nameKey === nameKey)) {
      throw fieldNameTaken(name, "organisation");
    }
    for (const projectId of await lockUsingProjects(tx, field._id)) {
      const theirs = await projectFields(tx, projectId);
      if (theirs.some((f) => f.id !== field.id && f.nameKey === nameKey)) {
        throw fieldNameTaken(name);
      }
    }
  }

  // Renumbers each project using the field, whose state just changed: the
  // active fields keep their order, this one, if active, last.
  private async replace(tx: FieldsMongo, fieldId: ObjectId) {
    for (const projectId of await lockUsingProjects(tx, fieldId)) {
      const active = (await projectFields(tx, projectId))
        .filter((f) => !f.archivedAt)
        .sort(
          (a, b) =>
            Number(a._id.equals(fieldId)) - Number(b._id.equals(fieldId)) ||
            a.order - b.order,
        );
      await renumber(tx, active);
    }
  }
}
