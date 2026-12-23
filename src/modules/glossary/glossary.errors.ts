import { fail } from "../../core/shared/errors";

export const termNotFound = () =>
  fail("glossary.errors.not-found", { status: 404 });

export const termDuplicate = (term: string) =>
  fail("glossary.errors.duplicate", {
    params: { term },
    status: 409,
    field: "term",
  });

export const tooManyTerms = (max: number) =>
  fail("glossary.errors.too-many", { params: { max }, status: 409 });

export const termStale = () =>
  fail("glossary.errors.stale-version", { status: 409 });
