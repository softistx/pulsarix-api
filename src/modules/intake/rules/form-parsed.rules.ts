import { ObjectId } from "mongodb";
import {
  type CustomFieldDocument,
  isChoice,
  parsedValue,
} from "../../fields/public";
import type { FormField } from "../../forms/public";
import type { FormAnswer } from "./submit-input.rules";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T[0-9:.+Z-]+)?$/;

export const hasValue = (given: FormAnswer) =>
  [given.text, given.number, given.date, given.optionIds].some(
    (value) => value !== null && value !== undefined,
  );

// The answer's value, read as a value of a project field of the question's kind
// would be. The options go by stand-in ids: theirs need not be ObjectIds.
export function parsedAnswer(field: FormField, given: FormAnswer) {
  const kind = field.kind ?? "text";
  const standIns = new Map(
    field.options.map((option) => [option.id, new ObjectId()]),
  );
  const options = field.options.map((option) => ({
    ...option,
    id: standIns.get(option.id) as ObjectId,
  }));
  const date = given.date;
  const parsed = parsedValue(
    { kind, options } as unknown as CustomFieldDocument,
    {
      text: given.text ?? null,
      number: given.number ?? null,
      date:
        date === null || date === undefined
          ? null
          : new Date(ISO_DATE.test(date) ? date : Number.NaN),
      optionIds:
        given.optionIds?.map((id) => standIns.get(id)?.toHexString() ?? id) ??
        null,
    },
  );
  if (!isChoice(kind) || "problem" in parsed || !parsed.value) return parsed;
  const chosen = new Set(parsed.value as string[]);
  return {
    value: options.flatMap((option, at) =>
      chosen.has(option.id.toHexString())
        ? [field.options[at]?.id as string]
        : [],
    ),
  };
}
