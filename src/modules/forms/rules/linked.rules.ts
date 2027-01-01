import { ObjectId } from "mongodb";
import type { FieldIssue } from "../../../core/shared/errors";
import { textFor } from "../../../i18n/chain";
import { isShipped } from "../../../i18n/shipped";
import {
  type CustomFieldDocument,
  type FieldKind,
  isChoice,
} from "../../fields/public";
import type {
  FormDefinition,
  FormField,
  FormLanguage,
  FormMapping,
  LocalizedText,
} from "../models";
import { withCodes } from "./codes.rules";
import { reidentified } from "./former-ids.rules";
import { LABEL, LONG, SHORT } from "./structure.rules";

// A question linked to a global field keeps a copy of what the field says: its
// texts, kind and options. Everything reading a definition reads the copy.

export type LinkedSources = ReadonlyMap<string, CustomFieldDocument>;

const fieldsOf = (definition: FormDefinition | undefined) =>
  (definition?.groups ?? []).flatMap((group) => group.fields);

const cut = (texts: LocalizedText[], max: number): LocalizedText[] =>
  texts.map(({ language, label }) => ({
    language,
    label: label.slice(0, max),
  }));

const holds = (texts: LocalizedText[], language: FormLanguage) =>
  texts.some((text) => text.language === language);

function labelsOf(source: CustomFieldDocument, main: FormLanguage) {
  const labels = [...(source.labels ?? [])];
  if (!holds(labels, main)) {
    labels.push({ language: main, label: source.name });
  }
  return cut(labels, LABEL);
}

function helpsOf(source: CustomFieldDocument, main: FormLanguage) {
  const helps = [...(source.helps ?? [])];
  const closest = textFor(helps, main);
  if (closest !== undefined && !holds(helps, main)) {
    helps.push({ language: main, label: closest });
  }
  return cut(helps, LONG);
}

// The field's options, their codes left for `withCodes` to restore, and the
// form's translations of them, whose main language is the field's own label.
function optionsOf(
  field: FormField,
  source: CustomFieldDocument,
  main: FormLanguage,
): Pick<FormField, "options" | "optionLabels"> {
  const former = new Map(field.options.map((o) => [o.id, o.formerIds]));
  const options = (isChoice(source.kind) ? source.options : [])
    .map((option) => ({
      id: option.id.toHexString(),
      code: "",
      label: option.label.slice(0, SHORT),
      colour: option.colour,
    }))
    .map((option) => {
      const formerIds = former.get(option.id);
      return formerIds ? { ...option, formerIds } : option;
    });
  const own = new Map(field.optionLabels.map((one) => [one.id, one.labels]));
  const optionLabels = options.flatMap(({ id, label }) => {
    const labels = own.get(id) ?? [];
    if (labels.length === 0) return [];
    const others = labels.filter((text) => text.language !== main);
    return [{ id, labels: [{ language: main, label }, ...others] }];
  });
  return { options, optionLabels };
}

export const materialised = (
  field: FormField,
  source: CustomFieldDocument,
  main: FormLanguage,
): FormField => ({
  ...field,
  kind: source.kind,
  labels: labelsOf(source, main),
  helps: helpsOf(source, main),
  ...optionsOf(field, source, main),
});

// The definition with every linked question copied from its field again; the
// codes are those `definition` holds.
export function refreshedLinks(
  definition: FormDefinition,
  sources: LinkedSources,
  main: FormLanguage,
): FormDefinition {
  const groups = definition.groups.map((group) => ({
    ...group,
    fields: group.fields.map((field) => {
      const source = sources.get(field.customFieldId ?? "");
      return source ? materialised(field, source, main) : field;
    }),
  }));
  return withCodes({ ...definition, groups }, { main, stored: definition });
}

function linkProblem(
  field: FormField,
  sources: LinkedSources,
  already: Set<string>,
): FieldIssue["code"] | null {
  if (field.source !== "custom") return "validation.errors.invalid";
  const source = sources.get(field.customFieldId ?? "");
  if (!source) return "forms.errors.linked-not-found";
  if (source.kind === "person") return "forms.errors.linked-person";
  // A link the draft already holds stays.
  return source.archivedAt && !already.has(source.id)
    ? "forms.errors.linked-archived"
    : null;
}

export function linkIssues(
  definition: FormDefinition,
  sources: LinkedSources,
  stored: FormDefinition,
): FieldIssue[] {
  const already = new Set(
    fieldsOf(stored).flatMap((field) => field.customFieldId ?? []),
  );
  return fieldsOf(definition).flatMap((field) => {
    if (!field.customFieldId) return [];
    const code = linkProblem(field, sources, already);
    const path = `fields.${field.id}.customFieldId`;
    return code ? [{ path, code, params: { id: field.id } }] : [];
  });
}

// What the linked questions prefill on their own, as mappings. A question
// mapped by hand, or a field another question is mapped to, is left out.
export function linkedMappings(
  definition: FormDefinition,
  explicit: readonly FormMapping[],
): FormMapping[] {
  const questions = new Set(explicit.map((one) => one.questionId));
  const targets = new Set(
    explicit.map((one) => one.customFieldId.toHexString()),
  );
  return fieldsOf(definition).flatMap((field) => {
    const target = field.customFieldId;
    if (!target || questions.has(field.id) || targets.has(target)) return [];
    const options = field.options.map(({ id }) => ({
      optionId: id,
      fieldOptionId: new ObjectId(id),
    }));
    const customFieldId = new ObjectId(target);
    return [{ questionId: field.id, customFieldId, options }];
  });
}

// Whether the text at `path` is one a linked question copies from its field,
// which nobody writes on the form.
export function isFieldText(definition: FormDefinition, path: string) {
  return fieldsOf(definition).some(
    (field) =>
      field.customFieldId &&
      [".labels", ".helps"].some((name) =>
        path.endsWith(`fields[#${field.id}]${name}`),
      ),
  );
}

const textInputs = (texts: LocalizedText[]) =>
  texts.filter(({ language }) => isShipped(language));

// What a new global field takes from the question it is made of.
export const globalFieldOf = (
  field: FormField & { kind: FieldKind },
  name: string,
) => ({
  name,
  kind: field.kind,
  options: field.options.map(({ label, colour }) => ({ label, colour })),
  labels: textInputs(field.labels),
  helps: textInputs(field.helps),
});

// The definition with the question linked to the field made of it: its options
// take the field's ids, in their order, and keep their codes and former ids.
export function linkedAs(
  definition: FormDefinition,
  questionId: string,
  source: CustomFieldDocument,
  main: FormLanguage,
): FormDefinition {
  const link = (field: FormField): FormField => {
    const ids = new Map(
      field.options.map((option, index) => [
        option.id,
        source.options[index]?.id.toHexString() ?? option.id,
      ]),
    );
    const moved = <T extends { id: string }>(one: T) => ({
      ...one,
      id: ids.get(one.id) ?? one.id,
    });
    return {
      ...field,
      customFieldId: source.id,
      options: field.options.map((option) =>
        reidentified(option, ids.get(option.id) ?? option.id),
      ),
      optionLabels: field.optionLabels.map(moved),
    };
  };
  const groups = definition.groups.map((group) => ({
    ...group,
    fields: group.fields.map((f) => (f.id === questionId ? link(f) : f)),
  }));
  const linked = { ...definition, groups };
  return refreshedLinks(linked, new Map([[source.id, source]]), main);
}
