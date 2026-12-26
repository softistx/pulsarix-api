import { isChoice } from "../../fields/public";
import {
  type Answer,
  type FormDefinition,
  type FormField,
  shownQuestions,
} from "../../forms/public";
import { hasValue, parsedAnswer } from "./form-parsed.rules";
import type { FormAnswer, SubmittedReport } from "./submit-input.rules";

// Which questions of a version a submission is shown, from what it sends.

export interface Submission {
  definition: FormDefinition;
  report: SubmittedReport;
  identified: boolean;
  email: string | null;
  attachments: boolean;
}

// A custom answer as conditions read it: option codes, a number, a text or a
// date. An empty or refused one is none.
function customAnswer(field: FormField, given: FormAnswer | undefined): Answer {
  if (!given || !hasValue(given)) return null;
  const parsed = parsedAnswer(field, given);
  if ("problem" in parsed || parsed.value === null) return null;
  if (isChoice(field.kind ?? "text")) {
    const chosen = parsed.value as string[];
    return field.options.flatMap((option) =>
      chosen.includes(option.id) ? [option.code] : [],
    );
  }
  const { value } = parsed;
  return value instanceof Date
    ? value.toISOString().slice(0, 10)
    : (value as string | number);
}

// A predefined question's answer. An identified reporter's e-mail is not asked.
function predefinedAnswer(sent: Submission, field: FormField): Answer {
  const { report } = sent;
  if (field.source === "title") return report.title;
  if (field.source === "description") return report.description;
  if (field.source === "type") return report.type ? [report.type] : null;
  if (field.source === "impact") return report.impact ? [report.impact] : null;
  if (field.source === "email") return sent.identified ? null : sent.email;
  const filed = sent.attachments && (report.files?.length ?? 0) > 0;
  return filed ? "attached" : null;
}

export function shownFields(sent: Submission): Set<string> {
  const given = new Map(
    (sent.report.answers ?? []).map((answer) => [answer.fieldId, answer]),
  );
  return shownQuestions(sent.definition.groups, {
    type: sent.report.type ? [sent.report.type] : null,
    answerOf: (field: FormField) =>
      field.source === "custom"
        ? customAnswer(field, given.get(field.id))
        : predefinedAnswer(sent, field),
  });
}
