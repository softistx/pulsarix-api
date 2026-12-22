import { fail } from "../../core/shared/errors";

export const ruleNotFound = () =>
  fail("automations.errors.not-found", { status: 404 });

// A rule that does not hold together, or that names something that is not of
// its project: `path` is the refused member of the input.
export const invalidRule = (path: string) =>
  fail("automations.errors.invalid-rule", {
    params: { path },
    status: 400,
    field: path,
  });

export const tooManyRules = (max: number) =>
  fail("automations.errors.too-many", { params: { max }, status: 409 });

export const ruleNameTaken = (name: string) =>
  fail("automations.errors.name-taken", {
    params: { name },
    status: 409,
    field: "name",
  });
