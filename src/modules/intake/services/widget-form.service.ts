import { type FormsMongo, listedForms } from "../../forms/public";
import type { Caller, IntakeMongo, WidgetConfig } from "../intake.types";
import type { WidgetKeyDocument } from "../models";
import { type PublicFormContent, publicForm } from "../rules/widget-form.rules";
import type { PublicIntake } from "./submit.service";

// `formVersionId` is what an answer to the form is checked against.
export interface PublicForm extends PublicFormContent {
  id: string;
  formVersionId: string;
}

export interface WidgetFormConfig extends WidgetConfig {
  // The first of `forms`, what a widget showing one form reads.
  form: PublicForm | null;
  forms: PublicForm[];
}

// The published versions of the key's usable forms, never a draft, in the key's
// order. Also a public link's one form (services/public-link.service.ts).
export async function offeredForms(
  mongo: IntakeMongo,
  key: WidgetKeyDocument,
  asked: Caller["language"],
): Promise<PublicForm[]> {
  const list = { projectId: key.projectId, formIds: key.formIds ?? [] };
  const [listed = []] = await listedForms(mongo as FormsMongo, [list]);
  const usable = listed.filter((one) => one.usable);
  if (usable.length === 0) return [];
  const ids = usable.flatMap(({ form }) => form.publishedVersionId ?? []);
  const versions = await mongo.db.formVersions.findMany({
    filter: { _id: { $in: ids } },
  });
  const byId = new Map(versions.map((version) => [version.id, version]));
  return usable.flatMap(({ form }) => {
    const version = byId.get(String(form.publishedVersionId));
    if (!version) return [];
    const language = { asked, main: form.mainLanguage };
    const content = publicForm(version.definition, language);
    return [{ ...content, id: form.id, formVersionId: version.id }];
  });
}

// What `widgetConfig` answers, under the same checks, and the key's forms.
export async function widgetForm(
  intake: PublicIntake,
  publicKey: string,
  caller: Caller,
): Promise<WidgetFormConfig> {
  const { key, mongo, config } = await intake.opened(publicKey, caller);
  const forms = config.enabled
    ? await offeredForms(mongo, key, caller.language)
    : [];
  return { ...config, form: forms[0] ?? null, forms };
}
