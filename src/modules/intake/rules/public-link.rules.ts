import { invalid } from "../../../core/shared/errors";
import type { SubmittedReport } from "./submit-input.rules";

// A public link has one form and no built-in one: its answers name the version.
export function requiredFormVersion(report: SubmittedReport): SubmittedReport {
  if (!report.formVersionId) {
    throw invalid([
      { path: "formVersionId", code: "validation.errors.required" },
    ]);
  }
  return report;
}
