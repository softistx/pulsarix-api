import { fileNotFound } from "../intake.errors";
import { fileKindName, pdfSize, previewSize } from "../intake.files.kinds";
import type { ClientReportFileDocument } from "../models";
import { downloadLink } from "./file-tickets.utils";

// The routes of the bytes (intake.files.read.ts), relative to the API. The
// picture is its `full` rendition (the upload is never kept); a PDF is served
// under `file`.
const urlOf = (file: ClientReportFileDocument) =>
  `/media/${fileKindName}/${file.storageKey}/${
    file.mime === "application/pdf" ? pdfSize : "full"
  }`;
export const fileUrl = (file: ClientReportFileDocument) =>
  file.storageKey ? urlOf(file) : "";
export const filePreviewUrl = (file: ClientReportFileDocument) =>
  file.storageKey && file.previewKey
    ? `/media/${fileKindName}/${file.storageKey}/${previewSize}`
    : null;

// The signed absolute link of one rendition (`ClientReportFile.downloadUrl`):
// 10 minutes, bound to the organisation, the file's key and the rendition. A
// file with no stored bytes, or no thumbnail for `preview`, has none.
export function fileDownloadUrl(
  file: ClientReportFileDocument,
  size: "full" | "preview",
  where: { organisationId: string; origin: string; secret: string },
  now: number = Date.now(),
): string {
  if (!file.storageKey || (size === "preview" && !file.previewKey)) {
    throw fileNotFound();
  }
  const rendition =
    size === "preview"
      ? previewSize
      : file.mime === "application/pdf"
        ? pdfSize
        : "full";
  return downloadLink(
    where.origin,
    where.secret,
    {
      organisationId: where.organisationId,
      key: file.storageKey,
      size: rendition,
    },
    now,
  );
}

// The reporter gets a thumbnail of a picture only: a PDF's preview is not
// offered back.
export const hasThumbnail = (file: {
  previewKey: string | null;
  mime: string;
}) => file.previewKey !== null && file.mime !== "application/pdf";
