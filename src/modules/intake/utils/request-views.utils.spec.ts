import { describe, expect, test } from "bun:test";
import type { ClientReportDocument } from "../models";
import { summaryOf, thumbnailUrl } from "./request-views.utils";

describe("summaryOf", () => {
  test("is the request as the list shows it", () => {
    const report = {
      id: "r1",
      title: "Title",
      description: "",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      declineReason: "spam",
    } as ClientReportDocument;
    const handler = { name: "Acme" } as never;
    expect(summaryOf(report, "received", 2, handler)).toEqual({
      id: "r1",
      title: "Title",
      publicState: "received",
      impact: null,
      type: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      declineReason: null,
      excerpt: null,
      unread: 2,
      handler,
    });
  });
});

describe("thumbnailUrl", () => {
  test("is null without a thumbnail", () => {
    expect(thumbnailUrl("/p", { id: "f1", thumbnail: true })).toBe("/p/f1");
    expect(thumbnailUrl("/p", { id: "f1", thumbnail: false })).toBeNull();
  });
});
