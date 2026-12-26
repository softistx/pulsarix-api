import { ObjectId } from "mongodb";
import { invalid } from "../../../core/shared/errors";
import {
  type FormField,
  type FormsMongo,
  listedForms,
} from "../../forms/public";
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

// The version a submission names, of a form the key offers: any version of it,
// the reporter may have had an older one open.
async function versionOf(
  mongo: IntakeMongo,
  key: WidgetKeyDocument,
  id: string,
) {
  const version = /^[0-9a-f]{24}$/.test(id)
    ? await mongo.db.formVersions.findById(new ObjectId(id))
    : null;
  const formIds = (key.formIds ?? []).filter((one) =>
    version?.formId.equals(one),
  );
  const list = { projectId: key.projectId, formIds };
  const [[listed] = []] = await listedForms(mongo as FormsMongo, [list]);
  if (!version || !listed?.usable) {
    const code = "forms.errors.not-found";
    throw invalid([{ path: "formVersionId", code }]);
  }
  return { version, form: listed.form };
}

// What the request keeps of its form, null for a submission naming none, and the
// predefined questions its conditions hid.
export async function requestFormOf(
  mongo: IntakeMongo,
  key: WidgetKeyDocument,
  sending: Sending,
): Promise<{ form: RequestForm | null; unasked: FormField["source"][] }> {
  const { report, email, identified, language } = sending;
  if (!report.formVersionId) {
    if (!report.answers) return { form: null, unasked: [] };
    const code = "validation.errors.required";
    throw invalid([{ path: "formVersionId", code }]);
  }
  const { version, form } = await versionOf(mongo, key, report.formVersionId);
  const { answers, issues, unasked } = answeredForm({
    definition: version.definition,
    asked: language,
    main: form.mainLanguage,
    report,
    identified,
    email,
    attachments: attachmentsOn(key),
  });
  if (issues.length > 0) throw invalid(issues);
  return {
    form: {
      formId: version.formId.toHexString(),
      versionId: version.id,
      versionNumber: version.number,
      name: form.name,
      answers,
    },
    unasked,
  };
}
