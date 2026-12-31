import { fail } from "../../core/shared/errors";
import { MAX_PAGES, type PdfProblem } from "./documents.pdf";
import { MAX_TEMPLATES } from "./documents.rules";

export const MAX_BYTES = 10 * 1024 * 1024;

export const templateNotFound = () =>
  fail("documents.errors.not-found", { status: 404 });

export const templateStale = () =>
  fail("documents.errors.stale-version", { status: 409 });

export const templateArchived = () =>
  fail("documents.errors.archived", { status: 409 });

export const tooManyTemplates = () =>
  fail("documents.errors.too-many", {
    params: { max: MAX_TEMPLATES },
    status: 409,
  });

export const signatureRequired = () =>
  fail("documents.errors.signature-required", {
    status: 409,
    field: "fields",
  });

// A key that names no file of the organisation's documents.
export const fileNotFound = () =>
  fail("documents.errors.file-not-found", {
    status: 404,
    field: "sourceKey",
  });

export const fileTooLarge = () =>
  fail("documents.errors.too-large", {
    params: { max: MAX_BYTES / 1024 / 1024 },
    status: 413,
  });

export const fileUnreadable = () =>
  fail("documents.errors.unreadable", { status: 422 });

// Why the PDF port refused a file, as the API's error.
export function pdfRefusal(problem: PdfProblem) {
  if (problem === "encrypted") {
    return fail("documents.errors.encrypted", { status: 422 });
  }
  if (problem === "signed") {
    return fail("documents.errors.already-signed", { status: 422 });
  }
  if (problem === "too-many-pages") {
    return fail("documents.errors.too-many-pages", {
      params: { max: MAX_PAGES },
      status: 422,
    });
  }
  return fileUnreadable();
}
