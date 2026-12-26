// The narrowing of the team's requests by the form they were sent with.

export interface FormScope {
  formIds?: readonly string[] | null | undefined;
  builtInForm?: boolean | null | undefined;
  defaultTab?: boolean | null | undefined;
}

// The Mongo filters of a form scope; `ownTabs` are the forms with their own tab
// in the project, which its default tab leaves out. None narrows nothing.
export function formScopeFilter(
  scope: FormScope | null | undefined,
  ownTabs: readonly string[] = [],
): Record<string, unknown>[] {
  const all: Record<string, unknown>[] = [];
  const any: Record<string, unknown>[] = [];
  if (scope?.formIds?.length) {
    any.push({ "form.formId": { $in: [...scope.formIds] } });
  }
  // A null match also takes the reports stored before the custom forms.
  if (scope?.builtInForm === true) any.push({ form: null });
  if (any.length > 0) all.push(any.length === 1 ? { ...any[0] } : { $or: any });
  if (scope?.defaultTab === true && ownTabs.length > 0) {
    all.push({ "form.formId": { $nin: [...ownTabs] } });
  }
  return all;
}
