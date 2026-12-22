import { type FieldsMongo, projectFields } from "../../fields/public";
import type { Caller, IntakeMongo, WidgetConfig } from "../intake.types";
import type { WidgetKeyDocument } from "../models";
import { type PublicFormContent, publicForm } from "../rules/widget-form.rules";
import type { PublicIntake } from "./submit.service";

// `formVersionId` is what an answer to the form is checked against.
export interface PublicForm extends PublicFormContent {
  formVersionId: string;
}

export interface WidgetFormConfig extends WidgetConfig {
  form: PublicForm | null;
}

// The published version of the key's form, never the draft; null when the key
// has none.
async function shownForm(
  mongo: IntakeMongo,
  key: WidgetKeyDocument,
  asked: Caller["language"],
): Promise<PublicForm | null> {
  if (!key.formId) return null;
  const form = await mongo.db.forms.findById(key.formId);
  if (!form?.publishedVersionId || !form.projectId.equals(key.projectId)) {
    return null;
  }
  const version = await mongo.db.formVersions.findById(form.publishedVersionId);
  if (!version) return null;
  const content = publicForm(
    version.definition,
    await projectFields(mongo as FieldsMongo, key.projectId),
    { asked, main: form.mainLanguage },
  );
  return { ...content, formVersionId: version.id };
}

// What `widgetConfig` answers, under the same checks, and the key's form.
export async function widgetForm(
  intake: PublicIntake,
  publicKey: string,
  caller: Caller,
): Promise<WidgetFormConfig> {
  const { key, mongo, config } = await intake.opened(publicKey, caller);
  const form = config.enabled
    ? await shownForm(mongo, key, caller.language)
    : null;
  return { ...config, form };
}
