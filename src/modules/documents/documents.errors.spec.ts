import { describe, expect, test } from "bun:test";
import {
  fileNotFound,
  fileTooLarge,
  fileUnreadable,
  linkClosed,
  linkNotFound,
  originNotAllowed,
  pdfRefusal,
  sendingClosed,
  sendingNotFound,
  signatureRequired,
  templateArchived,
  templateNotFound,
  templateNotPublished,
  templateStale,
  tooManyTemplates,
} from "./documents.errors";

describe("documents errors", () => {
  test("carry their code", () => {
    for (const [error, code] of [
      [templateNotFound(), "not-found"],
      [templateStale(), "stale-version"],
      [templateArchived(), "archived"],
      [signatureRequired(), "signature-required"],
      [fileNotFound(), "file-not-found"],
      [fileUnreadable(), "unreadable"],
      [templateNotPublished(), "not-published"],
      [sendingNotFound(), "sending-not-found"],
      [sendingClosed(), "sending-closed"],
      [linkNotFound(), "link-not-found"],
      [linkClosed(), "link-closed"],
      [originNotAllowed(), "origin-not-allowed"],
    ] as const) {
      expect(error.extensions?.["code"]).toBe(`documents.errors.${code}`);
    }
  });

  test("carry their limits", () => {
    expect(tooManyTemplates().extensions).toMatchObject({
      params: { max: 200 },
    });
    expect(fileTooLarge().extensions).toMatchObject({
      code: "documents.errors.too-large",
      params: { max: 10 },
    });
  });

  test("give each reason a file is refused its own code", () => {
    const code = (problem: Parameters<typeof pdfRefusal>[0]) =>
      pdfRefusal(problem).extensions?.["code"];
    expect(code("encrypted")).toBe("documents.errors.encrypted");
    expect(code("signed")).toBe("documents.errors.already-signed");
    expect(code("unreadable")).toBe("documents.errors.unreadable");
    expect(code("too-many-pages")).toBe("documents.errors.too-many-pages");
  });
});
