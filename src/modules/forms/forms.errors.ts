import { fail } from "../../core/shared/errors";

export const formNotFound = () =>
  fail("forms.errors.not-found", { status: 404 });

export const formNameTaken = (name: string) =>
  fail("forms.errors.name-taken", {
    params: { name },
    status: 409,
    field: "name",
  });

export const tooManyForms = (max: number) =>
  fail("forms.errors.too-many", { params: { max }, status: 409 });

export const formStale = () =>
  fail("forms.errors.stale-version", { status: 409 });

export const formInUse = () => fail("forms.errors.in-use", { status: 409 });

export const formNotPublished = () =>
  fail("forms.errors.not-published", { status: 409 });

export const formProjectArchived = () =>
  fail("forms.errors.project-archived", { status: 409 });
