import { asText } from "../../core/shared/changes";
import type { CustomFieldDocument, FieldKind } from "./fields.model";
import { listed } from "./fields.rules";

export const MAX_TEXT = 2000;

// A value as an issue stores it, under its field's hex id: a text or a person's
// account id, a number, a date, or the hex ids of the chosen options (one for
// `singleChoice`).
export type FieldValue = string | number | Date | string[];
export type FieldValues = Record<string, FieldValue>;

// The value as given: one member, the one of the field's kind.
export interface ValueInput {
  text?: string | null;
  number?: number | null;
  date?: Date | null;
  optionIds?: string[] | null;
  personId?: string | null;
}

// The value as GraphQL answers it.
export interface ShownValue extends ValueInput {
  fieldId: string;
  kind: FieldKind;
}

export const memberOf = {
  text: "text",
  number: "number",
  date: "date",
  singleChoice: "optionIds",
  multiChoice: "optionIds",
  person: "personId",
} as const satisfies Record<FieldKind, keyof ValueInput>;

export const isChoice = (kind: FieldKind): boolean =>
  memberOf[kind] === "optionIds";

export const appliesTo = <Type extends string>(
  field: { types: readonly Type[] },
  type: Type,
): boolean => field.types.length === 0 || field.types.includes(type);

export type ParsedValue =
  | { value: FieldValue | null }
  | { problem: "value-invalid" | "option-not-found" };

const invalidValue: ParsedValue = { problem: "value-invalid" };

// The chosen options, each once, in the field's order.
function parsedOptions(
  field: CustomFieldDocument,
  given: readonly string[],
): ParsedValue {
  const wanted = new Set(given.map((id) => id.toLowerCase()));
  const chosen = field.options
    .map((option) => option.id.toHexString())
    .filter((id) => wanted.has(id));
  if (chosen.length !== wanted.size) return { problem: "option-not-found" };
  if (field.kind === "singleChoice" && chosen.length > 1) return invalidValue;
  return { value: chosen.length > 0 ? chosen : null };
}

function parsedText(text: string): ParsedValue {
  const trimmed = text.trim();
  if (trimmed.length > MAX_TEXT) return invalidValue;
  return { value: trimmed || null };
}

// The value to store for `input`, null to clear (no input, a blank text or no
// option). A person's membership is the caller's to check.
export function parsedValue(
  field: CustomFieldDocument,
  input: ValueInput | null | undefined,
): ParsedValue {
  if (!input) return { value: null };
  const member = memberOf[field.kind];
  const given = Object.entries(input).filter(
    ([, value]) => value !== null && value !== undefined,
  );
  if (given.length !== 1 || given[0]?.[0] !== member) return invalidValue;
  if (member === "text") return parsedText(input.text ?? "");
  if (member === "optionIds") {
    return parsedOptions(field, input.optionIds ?? []);
  }
  if (member === "number") {
    return Number.isFinite(input.number)
      ? { value: input.number as number }
      : invalidValue;
  }
  if (member === "date") {
    return Number.isNaN(input.date?.getTime())
      ? invalidValue
      : { value: input.date as Date };
  }
  return input.personId ? { value: input.personId } : invalidValue;
}

// The options of `value` the field still has, in its order.
const keptOptions = (field: CustomFieldDocument, value: FieldValue) =>
  field.options.filter(
    (option) => Array.isArray(value) && value.includes(option.id.toHexString()),
  );

// The value as answered, or null when there is none to show (a removed option
// is left out).
function shownValue(
  field: CustomFieldDocument,
  value: FieldValue | undefined,
): ShownValue | null {
  if (value === undefined) return null;
  const base = { fieldId: field._id.toHexString(), kind: field.kind };
  if (!isChoice(field.kind)) return { ...base, [memberOf[field.kind]]: value };
  const optionIds = keptOptions(field, value).map((o) => o.id.toHexString());
  return optionIds.length > 0 ? { ...base, optionIds } : null;
}

// The values an issue of `type` shows: those of the fields that apply to it,
// the active ones in order then the archived ones.
export function shownValues(
  fields: readonly CustomFieldDocument[],
  values: FieldValues,
  type: CustomFieldDocument["types"][number],
): ShownValue[] {
  return listed(fields, true)
    .filter((field) => appliesTo(field, type))
    .flatMap((field) => {
      const shown = shownValue(field, values[field._id.toHexString()]);
      return shown ? [shown] : [];
    });
}

// A value as the activity journal reads: options by their labels.
export function readableValue(
  field: CustomFieldDocument,
  value: FieldValue | null | undefined,
): string | null {
  if (value === null || value === undefined) return null;
  if (!isChoice(field.kind)) return asText(value);
  const labels = keptOptions(field, value).map((option) => option.label);
  return labels.length > 0 ? asText(labels.join(", ")) : null;
}
