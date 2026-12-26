import type { ModuleMongo } from "../../config/db";

export type FormsMongo = ModuleMongo<"forms">;

// Who uses a form, asked inside the transaction that deletes, archives or
// unlinks it. Another module registers what it knows.

// Whether something that still answers shows the form; `projectId` given, only
// that project's.
export type FormUsage = (
  mongo: FormsMongo,
  formId: string,
  projectId?: string,
) => Promise<boolean>;

// Whether a request was sent with the form.
export type FormRequests = (
  mongo: FormsMongo,
  formId: string,
) => Promise<boolean>;

const usages = new Set<FormUsage>();
const requests = new Set<FormRequests>();

// Registers a check; the returned function removes it.
export function registerFormUsage(usage: FormUsage): () => void {
  usages.add(usage);
  return () => {
    usages.delete(usage);
  };
}

export function registerFormRequests(check: FormRequests): () => void {
  requests.add(check);
  return () => {
    requests.delete(check);
  };
}

export async function formIsUsed(
  mongo: FormsMongo,
  formId: string,
  projectId?: string,
) {
  for (const usage of usages) {
    if (await usage(mongo, formId, projectId)) return true;
  }
  return false;
}

export async function formHasRequestsSent(mongo: FormsMongo, formId: string) {
  for (const check of requests) {
    if (await check(mongo, formId)) return true;
  }
  return false;
}
