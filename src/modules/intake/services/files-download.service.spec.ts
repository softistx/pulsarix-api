import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { ClientReportFileDocument } from "../models";
import { readDownload } from "../utils/file-tickets.utils";
import { fileDownloadUrl } from "../utils/file-urls.utils";
import { reportFileOf } from "./files-team.service";

const SECRET = "s".repeat(40);
const where = {
  organisationId: "a".repeat(24),
  origin: "https://api.example.test",
  secret: SECRET,
};
const file = (extra: Partial<ClientReportFileDocument>) =>
  ({
    _id: new ObjectId(),
    mime: "image/webp",
    storageKey: "11111111-2222-3333-4444-555555555555",
    previewKey: "256",
    ...extra,
  }) as ClientReportFileDocument;
const claimsOf = (url: string) =>
  readDownload(SECRET, url.slice(url.lastIndexOf("/") + 1));

describe("fileDownloadUrl", () => {
  test("a picture links its full rendition or its thumbnail", () => {
    expect(claimsOf(fileDownloadUrl(file({}), "full", where))?.size).toBe(
      "full",
    );
    expect(claimsOf(fileDownloadUrl(file({}), "preview", where))?.size).toBe(
      "256",
    );
  });

  test("a PDF links the file itself", () => {
    const pdf = file({ mime: "application/pdf", previewKey: null });
    expect(claimsOf(fileDownloadUrl(pdf, "full", where))?.size).toBe("file");
  });

  test("no stored bytes, or no thumbnail for preview, is file-not-found", () => {
    const code = (run: () => string) => {
      try {
        run();
      } catch (error) {
        return (error as { extensions: { code: string } }).extensions.code;
      }
      return null;
    };
    expect(
      code(() => fileDownloadUrl(file({ storageKey: null }), "full", where)),
    ).toBe("intake.errors.file-not-found");
    expect(
      code(() => fileDownloadUrl(file({ previewKey: null }), "preview", where)),
    ).toBe("intake.errors.file-not-found");
  });
});

describe("reportFileOf", () => {
  const report = { _id: new ObjectId() };
  const mongo = (
    reportRow: object | null,
    fileRow: object | null,
    seen: Array<Record<string, unknown>> = [],
  ) =>
    ({
      db: {
        clientReports: { findById: async () => reportRow },
        clientReportFiles: {
          findFirst: async (filter: Record<string, unknown>) => {
            seen.push(filter);
            return fileRow;
          },
        },
      },
    }) as unknown as Parameters<typeof reportFileOf>[0];
  const codeOf = async (run: () => Promise<unknown>) => {
    try {
      await run();
    } catch (error) {
      return (error as { extensions: { code: string } }).extensions.code;
    }
    return null;
  };

  test("reads one stored file of the report, quarantined included", async () => {
    const seen: Array<Record<string, unknown>> = [];
    const stored = file({});
    const found = await reportFileOf(
      mongo(report, stored, seen),
      report._id.toHexString(),
      stored._id.toHexString(),
    );
    expect(found).toBe(stored);
    expect(seen[0]).toMatchObject({
      reportId: report._id,
      state: { $in: ["quarantined", "released"] },
    });
  });

  test("an unknown or erased report is not-found", async () => {
    const id = new ObjectId().toHexString();
    expect(await codeOf(() => reportFileOf(mongo(null, null), id, id))).toBe(
      "intake.errors.not-found",
    );
    expect(
      await codeOf(() =>
        reportFileOf(mongo({ ...report, erasedAt: new Date() }, null), id, id),
      ),
    ).toBe("intake.errors.not-found");
  });

  test("another report's file, or one with no bytes, is file-not-found", async () => {
    const id = new ObjectId().toHexString();
    expect(await codeOf(() => reportFileOf(mongo(report, null), id, id))).toBe(
      "intake.errors.file-not-found",
    );
    expect(
      await codeOf(() =>
        reportFileOf(mongo(report, file({ storageKey: null })), id, id),
      ),
    ).toBe("intake.errors.file-not-found");
  });
});
