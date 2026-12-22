import type { ModuleMongo } from "../../config/db";

export type FormsMongo = ModuleMongo<"forms">;

// Asks whether something outside this module still shows a form, so that
// `deleteForm` refuses it (409 `forms.errors.in-use`) without this module
// importing it. The widget keys register theirs. It runs inside the deleting
// transaction, the project locked.
export type FormUsage = (mongo: FormsMongo, formId: string) => Promise<boolean>;

const usages = new Set<FormUsage>();

// Registers a check; the returned function removes it.
export function registerFormUsage(usage: FormUsage): () => void {
  usages.add(usage);
  return () => {
    usages.delete(usage);
  };
}

export async function formIsUsed(mongo: FormsMongo, formId: string) {
  for (const usage of usages) {
    if (await usage(mongo, formId)) return true;
  }
  return false;
}
