import { describe, expect, test } from "bun:test";
import { formScopeFilter } from "./form-scope.utils";

describe("formScopeFilter", () => {
  test("narrows nothing without a form to narrow by", () => {
    expect(formScopeFilter(undefined)).toEqual([]);
    expect(formScopeFilter({ formIds: [], builtInForm: false })).toEqual([]);
    expect(formScopeFilter({ defaultTab: true }, [])).toEqual([]);
  });

  test("keeps the chosen forms, the built-in one or both", () => {
    expect(formScopeFilter({ formIds: ["a"] })).toEqual([
      { "form.formId": { $in: ["a"] } },
    ]);
    expect(formScopeFilter({ builtInForm: true })).toEqual([{ form: null }]);
    expect(formScopeFilter({ formIds: ["a"], builtInForm: true })).toEqual([
      { $or: [{ "form.formId": { $in: ["a"] } }, { form: null }] },
    ]);
  });

  test("leaves the forms with their own tab out of the default tab", () => {
    expect(formScopeFilter({ defaultTab: true }, ["a"])).toEqual([
      { "form.formId": { $nin: ["a"] } },
    ]);
  });
});
