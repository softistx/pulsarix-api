import { fail } from "../../core/shared/errors";
import { MAX_PAGES, type PdfProblem } from "./documents.pdf";
import { MAX_FIELDS, MAX_TEMPLATES } from "./rules";

export const MAX_BYTES = 10 * 1024 * 1024;

export const templateNotFound = () =>
  fail("documents.errors.not-found", { status: 404 });

export const templateStale = () =>
  fail("documents.errors.stale-version", { status: 409 });

export const templateArchived = () =>
  fail("documents.errors.archived", { status: 409 });

export const templateNotPublished = () =>
  fail("documents.errors.not-published", {
    status: 409,
    field: "templateId",
  });

export const sendingNotFound = () =>
  fail("documents.errors.sending-not-found", { status: 404 });

// The sending's state no longer allows what was asked.
export const sendingClosed = () =>
  fail("documents.errors.sending-closed", { status: 409 });

// The signer's link: unknown, replaced or cancelled, all the same answer.
export const linkNotFound = () =>
  fail("documents.errors.link-not-found", { status: 404 });

// A link whose document can no longer be read or acted on.
export const linkClosed = () =>
  fail("documents.errors.link-closed", { status: 410 });

// The signed file could not be made or stored: nothing is signed, try again.
export const signingFailed = () =>
  fail("documents.errors.signing-failed", { status: 503 });

export const originNotAllowed = () =>
  fail("documents.errors.origin-not-allowed", { status: 403 });

export const tooManyTemplates = () =>
  fail("documents.errors.too-many", {
    params: { max: MAX_TEMPLATES },
    status: 409,
  });

// A form asking more than a template holds.
export const tooManyFields = () =>
  fail("documents.errors.too-many-fields", {
    params: { max: MAX_FIELDS },
    status: 422,
    field: "formId",
  });

// A text the document's font cannot draw.
export const unsupportedCharacters = () =>
  fail("documents.errors.unsupported-characters", {
    status: 422,
    field: "formId",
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
