import { fail } from "../../core/shared/errors";

export const fieldNotFound = () =>
  fail("fields.errors.not-found", { status: 404 });

// Taken in one project (the default), or among the global fields.
export const fieldNameTaken = (
  name: string,
  of: "project" | "organisation" = "project",
) =>
  fail("fields.errors.name-taken", {
    params: { name, of },
    status: 409,
    field: "name",
  });

// 50 active fields per project, both scopes counted; 100 active global fields
// per organisation; 50 options per field.
export const tooMany = (of: "fields" | "global" | "options", max: number) =>
  fail("fields.errors.too-many", {
    params: { of, max },
    status: 409,
    ...(of === "options" && { field: "options" }),
  });

export const optionNotFound = () =>
  fail("fields.errors.option-not-found", { status: 409, field: "options" });

// An archived field is not edited nor reordered: unarchive it first.
export const fieldArchived = () =>
  fail("fields.errors.archived", { status: 409 });

// A value, or a filter's comparison, that does not fit the field's kind.
export const fieldValueInvalid = () =>
  fail("fields.errors.value-invalid", { status: 400 });

export const fieldTypeNotAllowed = () =>
  fail("fields.errors.type-not-allowed", { status: 409 });

export const fieldPersonNotMember = () =>
  fail("fields.errors.person-not-member", { status: 409 });

// A global field's name, kind and options change at the organisation's level
// only, and it is archived there.
export const fieldGlobal = () => fail("fields.errors.global", { status: 409 });
