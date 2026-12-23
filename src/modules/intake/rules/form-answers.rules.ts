import { ObjectId } from "mongodb";
import type { FieldIssue } from "../../../core/shared/errors";
import { textFor } from "../../../i18n/chain";
import {
  appliesTo,
  type CustomFieldDocument,
  isChoice,
  parsedValue,
} from "../../fields/public";
import type {
  FormDefinition,
  FormField,
  FormGroup,
  FormLanguage,
  LocalizedText,
} from "../../forms/public";
import type { RequestAnswer } from "../models";
import { askable, keptChoices } from "./form-askable.rules";
import type { FormAnswer, SubmittedReport } from "./submit-input.rules";

// A submission checked against the version of the form the reporter had open,
// and the entries the request keeps of it.

export interface AnsweredForm {
  definition: FormDefinition;
  projectFields: ReadonlyMap<string, CustomFieldDocument>;
  // The language asked, else the form's main one, else English.
  asked: FormLanguage;
  main: FormLanguage;
  report: SubmittedReport;
  // Set for a reporter the host vouched for: their e-mail is the token's.
  identified: boolean;
  email: string | null;
  // Whether the key takes files.
  attachments: boolean;
}

// One field of the version, and the answer given for it.
interface Asked {
  group: FormGroup;
  field: FormField;
  given: FormAnswer | undefined;
  path: string;
}

type Value = Pick<RequestAnswer, "text" | "number" | "date" | "options">;
type Outcome = { entry: RequestAnswer } | { issue: FieldIssue } | null;

const EMPTY: Value = { text: null, number: null, date: null, options: [] };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T[0-9:.+Z-]+)?$/;

const said = (texts: LocalizedText[], form: AnsweredForm) =>
  textFor(texts, form.asked, form.main) ?? null;

const refusal = (path: string, code: FieldIssue["code"]): Outcome => ({
  issue: { path, code },
});

const hasValue = (given: FormAnswer) =>
  [given.text, given.number, given.date, given.optionIds].some(
    (value) => value !== null && value !== undefined,
  );

function entryOf(
  form: AnsweredForm,
  { group, field, given }: Asked,
  value: Value = EMPTY,
): RequestAnswer {
  const current = form.projectFields.get(field.customFieldId ?? "");
  const own = current?.name ?? field.customField?.name ?? field.source;
  return {
    fieldId: field.id,
    source: field.source,
    group: said(group.title, form),
    label: said(field.labels, form) ?? own,
    kind: field.customField?.kind ?? null,
    hidden: field.hidden,
    // A hidden field is the host's unless the widget says the reporter typed it.
    fromHost: given?.fromHost ?? field.hidden,
    ...value,
  };
}

// The value of a predefined field, as the request's own property holds it.
function sentValue(form: AnsweredForm, source: FormField["source"]): boolean {
  const { report, email } = form;
  if (source === "description") return report.description !== "";
  if (source === "type") return !!report.type;
  if (source === "impact") return !!report.impact;
  if (source === "email") return !!email;
  if (source === "attachments") return (report.files?.length ?? 0) > 0;
  return true;
}

// Whether the API may require the predefined field of this submission.
const demanded = (form: AnsweredForm, source: FormField["source"]) =>
  !(source === "email" && form.identified) &&
  !(source === "attachments" && !form.attachments);

const INPUT_PATH: Partial<Record<FormField["source"], string>> = {
  attachments: "files",
};

function predefined(form: AnsweredForm, asked: Asked): Outcome {
  const { field, given, path } = asked;
  const { source } = field;
  if (given && hasValue(given)) {
    return refusal(path, "validation.errors.invalid");
  }
  const at = INPUT_PATH[source] ?? source;
  if (!sentValue(form, source)) {
    return field.required && demanded(form, source)
      ? refusal(at, "validation.errors.required")
      : null;
  }
  if (source === "type" || source === "impact") {
    const kept = keptChoices(field, source).map((choice) => choice.id);
    if (!kept.includes(form.report[source] as string)) {
      return refusal(at, "validation.errors.invalid");
    }
  }
  return { entry: entryOf(form, asked) };
}

// The options the version froze and those the project field has today.
function knownOptions(form: AnsweredForm, field: FormField) {
  const current = form.projectFields.get(field.customFieldId ?? "");
  const all = [
    ...(field.customField?.options ?? []),
    ...(current?.options ?? []).map((o) => ({ ...o, id: o.id.toHexString() })),
  ];
  return new Map(all.map((option) => [option.id, option]));
}

function optionsOf(form: AnsweredForm, field: FormField, ids: string[]) {
  const known = knownOptions(form, field);
  const current = form.projectFields.get(field.customFieldId ?? "");
  return ids.map((id) => {
    const today = current?.options.find((o) => o.id.toHexString() === id);
    const listed = field.optionLabels.find((o) => o.id === id);
    const label = said(listed?.labels ?? [], form) ?? today?.label;
    return { id, label: label ?? known.get(id)?.label ?? id };
  });
}

// The answer's value, read as a value of the project field would be.
function parsedAnswer(form: AnsweredForm, field: FormField, given: FormAnswer) {
  const kind = field.customField?.kind ?? "text";
  const options = [...knownOptions(form, field).values()].map((option) => ({
    ...option,
    id: new ObjectId(option.id),
  }));
  const date = given.date;
  return parsedValue({ kind, options } as unknown as CustomFieldDocument, {
    text: given.text ?? null,
    number: given.number ?? null,
    date:
      date === null || date === undefined
        ? null
        : new Date(ISO_DATE.test(date) ? date : Number.NaN),
    optionIds: given.optionIds ?? null,
  });
}

function custom(form: AnsweredForm, asked: Asked): Outcome {
  const { field, given, path } = asked;
  // An empty answer (a host may prefill one) counts as none.
  const none =
    field.required && askable(field, form.projectFields)
      ? refusal(path, "validation.errors.required")
      : null;
  if (!given || !hasValue(given)) return none;
  const parsed = parsedAnswer(form, field, given);
  if ("problem" in parsed) {
    return refusal(path, `fields.errors.${parsed.problem}`);
  }
  if (parsed.value === null) return none;
  const kind = field.customField?.kind ?? "text";
  const value: Value = isChoice(kind)
    ? { ...EMPTY, options: optionsOf(form, field, parsed.value as string[]) }
    : {
        ...EMPTY,
        ...(kind === "text" && { text: parsed.value as string }),
        ...(kind === "number" && { number: parsed.value as number }),
        ...(kind === "date" && { date: parsed.value as Date }),
      };
  return { entry: entryOf(form, asked, value) };
}

// The answers by field id, refusing one for no field of the version and a
// second one for the same field.
function byField(definition: FormDefinition, answers: FormAnswer[]) {
  const fields = new Set(
    definition.groups.flatMap((group) => group.fields.map((field) => field.id)),
  );
  const found = new Map<string, { given: FormAnswer; index: number }>();
  const issues: FieldIssue[] = [];
  answers.forEach((given, index) => {
    if (!fields.has(given.fieldId) || found.has(given.fieldId)) {
      const path = `answers.${index}`;
      issues.push({ path, code: "validation.errors.invalid" });
    } else found.set(given.fieldId, { given, index });
  });
  return { found, issues };
}

// The entries to keep, in form order, or every refusal. A field that does not
// apply to the request's type is neither required nor kept.
export function answeredForm(form: AnsweredForm): {
  answers: RequestAnswer[];
  issues: FieldIssue[];
} {
  const { found, issues } = byField(form.definition, form.report.answers ?? []);
  const answers: RequestAnswer[] = [];
  const type = form.report.type ?? "";
  for (const group of form.definition.groups) {
    for (const field of group.fields) {
      if (!appliesTo<string>(group, type) || !appliesTo<string>(field, type)) {
        continue;
      }
      const at = found.get(field.id);
      const path = `answers.${at ? at.index : field.id}`;
      const asked = { group, field, given: at?.given, path };
      const outcome =
        field.source === "custom"
          ? custom(form, asked)
          : predefined(form, asked);
      if (!outcome) continue;
      if ("issue" in outcome) issues.push(outcome.issue);
      else answers.push(outcome.entry);
    }
  }
  return { answers, issues };
}
