import { describe, expect, test } from "bun:test";
import { previewSize } from "../intake.files.kinds";
import type { ClientReportFileDocument } from "../models";
import {
  fileDownloadUrl,
  filePreviewUrl,
  fileUrl,
  hasThumbnail,
} from "./file-urls.utils";

const file = (over: Partial<ClientReportFileDocument>) =>
  ({
    storageKey: "k1",
    previewKey: "p1",
    mime: "image/png",
    ...over,
  }) as ClientReportFileDocument;
const where = {
  organisationId: "a".repeat(24),
  origin: "https://api.example.test",
  secret: "s".repeat(40),
};

describe("a report file's addresses", () => {
  test("a file with no stored bytes has none", () => {
    const none = file({ storageKey: null, previewKey: null });
    expect(fileUrl(none)).toBe("");
    expect(filePreviewUrl(none)).toBeNull();
    expect(() => fileDownloadUrl(none, "full", where)).toThrow();
  });
  test("a picture has a full rendition and a preview", () => {
    expect(fileUrl(file({}))).toEndWith("/k1/full");
    expect(filePreviewUrl(file({}))).toEndWith(`/k1/${previewSize}`);
    expect(fileDownloadUrl(file({}), "full", where)).toStartWith(where.origin);
  });
  test("no thumbnail, no preview link", () => {
    const bare = file({ previewKey: null });
    expect(() => fileDownloadUrl(bare, "preview", where)).toThrow();
  });
  test("only a picture's thumbnail is offered to the reporter", () => {
    expect(hasThumbnail(file({}))).toBe(true);
    expect(hasThumbnail(file({ mime: "application/pdf" }))).toBe(false);
    expect(hasThumbnail(file({ previewKey: null }))).toBe(false);
  });
});
