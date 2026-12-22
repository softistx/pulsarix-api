import { ObjectId } from "mongodb";
import { invalid } from "../../../core/shared/errors";
import { type FieldsMongo, projectFields } from "../../fields/public";
import type { Caller, IntakeMongo } from "../intake.types";
import type { RequestForm, WidgetKeyDocument } from "../models";
import { answeredForm } from "../rules/form-answers.rules";
import type { SubmittedReport } from "../rules/submit-input.rules";
import { attachmentsOn } from "../utils/attachments.utils";

export interface Sending {
  report: SubmittedReport;
  email: string | null;
  identified: boolean;
  language: Caller["language"];
}

// The version a submission names, of a form of the key's project: any of them,
// the reporter may have had an older one open.
async function versionOf(
  mongo: IntakeMongo,
  key: WidgetKeyDocument,
  id: string,
) {
  const version = /^[0-9a-f]{24}$/.test(id)
    ? await mongo.db.formVersions.findById(new ObjectId(id))
    : null;
  if (!version?.projectId.equals(key.projectId)) {
    const code = "forms.errors.not-found";
    throw invalid([{ path: "formVersionId", code }]);
  }
  return version;
}

// What the request keeps of its form: null for a submission naming none.
export async function requestFormOf(
  mongo: IntakeMongo,
  key: WidgetKeyDocument,
  sending: Sending,
): Promise<RequestForm | null> {
  const { report, email, identified, language } = sending;
  if (!report.formVersionId) {
    if (!report.answers) return null;
    const code = "validation.errors.required";
    throw invalid([{ path: "formVersionId", code }]);
  }
  const version = await versionOf(mongo, key, report.formVersionId);
  const form = await mongo.db.forms.findById(version.formId);
  const fields = await projectFields(mongo as FieldsMongo, key.projectId);
  const { answers, issues } = answeredForm({
    definition: version.definition,
    projectFields: new Map(fields.map((field) => [field.id, field])),
    asked: language,
    main: form?.mainLanguage ?? "en",
    report,
    identified,
    email,
    attachments: attachmentsOn(key),
  });
  if (issues.length > 0) throw invalid(issues);
  return {
    formId: version.formId.toHexString(),
    versionId: version.id,
    versionNumber: version.number,
    name: form?.name ?? "",
    answers,
  };
}
