import { fail } from "../../core/shared/errors";

// `field` names the input that pointed at the form, when one did.
export const formNotFound = (field?: string) =>
  fail("forms.errors.not-found", { status: 404, ...(field && { field }) });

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

export const formNotPublished = (field?: string) =>
  fail("forms.errors.not-published", { status: 409, ...(field && { field }) });

export const formArchived = (field?: string) =>
  fail("forms.errors.archived", { status: 409, ...(field && { field }) });

// Kept for the requests sent with it: it is archived instead.
export const formHasRequests = () =>
  fail("forms.errors.has-requests", { status: 409 });

export const tooManyLinks = (max: number) =>
  fail("forms.errors.too-many-links", { params: { max }, status: 409 });

export const formNotLinked = () =>
  fail("forms.errors.not-linked", { status: 404, field: "formId" });

// A form the project does not offer, where the project wants to show it.
export const formOfAnotherProject = (field: string) =>
  fail("projects.errors.wrong-project", { status: 409, field });

export const formProjectArchived = () =>
  fail("forms.errors.project-archived", { status: 409 });

export const formMainLanguage = () =>
  fail("forms.errors.main-language", { status: 409, field: "languages" });

// Removing it would lose what a person wrote: the texts go first, by a save.
export const formLanguageHasTexts = (language: string) =>
  fail("forms.errors.language-has-texts", {
    params: { language },
    status: 409,
    field: "languages",
  });

export const formLanguageNotListed = () =>
  fail("forms.errors.language-not-listed", { status: 409, field: "language" });

export const formNoProposal = () =>
  fail("forms.errors.no-proposal", { status: 409 });

export const formTranslationUnavailable = () =>
  fail("forms.errors.translation-unavailable", { status: 503 });

export const formTranslationCapReached = () =>
  fail("forms.errors.translation-cap-reached", { status: 409 });
