import { fail } from "../../core/shared/errors";

export const fieldNotFound = () =>
  fail("fields.errors.not-found", { status: 404 });

export const fieldNameTaken = (name: string) =>
  fail("fields.errors.name-taken", {
    params: { name },
    status: 409,
    field: "name",
  });

// 50 active fields per project, 50 options per field.
export const tooMany = (of: "fields" | "options", max: number) =>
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
