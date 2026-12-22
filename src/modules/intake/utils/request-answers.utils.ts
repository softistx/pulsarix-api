import type { ClientReportDocument } from "../models";

// The answers as the reporter reads them: what the host supplied to a field the
// form does not draw is the team's only.
export const reporterAnswers = (report: Pick<ClientReportDocument, "form">) =>
  (report.form?.answers ?? [])
    .filter((answer) => !(answer.hidden && answer.fromHost))
    .map(({ fieldId, source, group, label, kind, text, number, ...rest }) => ({
      fieldId,
      source,
      group,
      label,
      kind,
      text,
      number,
      date: rest.date?.toISOString() ?? null,
      options: rest.options.map((option) => option.label),
    }));
