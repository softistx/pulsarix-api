import type { FormField } from "../../forms/public";
import type { CheckedFile } from "../rules/files-input.rules";
import type { SubmittedReport } from "../rules/submit-input.rules";

// A submission without what its form's conditions hid: a widget that does not
// read them may still send it.
export function withoutUnasked(
  sent: {
    report: SubmittedReport;
    email: string | null;
    files: CheckedFile[];
  },
  unasked: FormField["source"][],
  identified: boolean,
) {
  const hidden = new Set(unasked);
  const { report } = sent;
  return {
    report: {
      ...report,
      description: hidden.has("description") ? "" : report.description,
      impact: hidden.has("impact") ? null : report.impact,
    },
    // An identified reporter's address is the token's, not an answer.
    email: hidden.has("email") && !identified ? null : sent.email,
    files: hidden.has("attachments") ? [] : sent.files,
  };
}
