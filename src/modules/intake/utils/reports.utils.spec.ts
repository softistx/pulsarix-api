import { describe, expect, test } from "bun:test";
import {
  declineReasonShown,
  excerptOf,
  reporterEmailOf,
} from "./reports.utils";

describe("declineReasonShown", () => {
  test("a reason is shown only when the team wrote it knowing so", () => {
    expect(
      declineReasonShown({ declineReason: "no", declineReasonPublic: true }),
    ).toBe("no");
    expect(
      declineReasonShown({ declineReason: "no", declineReasonPublic: false }),
    ).toBeNull();
    expect(declineReasonShown({ declineReason: "no" })).toBeNull();
  });
});

describe("reporterEmailOf", () => {
  test("an identified report keeps the host's e-mail, never the form's", () => {
    const identity = { reporterKey: "u", reporterName: null, email: null };
    expect(reporterEmailOf(identity, { email: "form@x.io" })).toBeNull();
    expect(
      reporterEmailOf({ ...identity, email: "host@x.io" }, { email: "f@x.io" }),
    ).toBe("host@x.io");
  });

  test("an unidentified report uses the form's address", () => {
    expect(reporterEmailOf(null, { email: "form@x.io" })).toBe("form@x.io");
    expect(reporterEmailOf(null, { email: "" })).toBeNull();
    expect(reporterEmailOf(null, {})).toBeNull();
  });
});

describe("excerptOf", () => {
  test("an empty or blank description has no excerpt", () => {
    expect(excerptOf("")).toBeNull();
    expect(excerptOf(" \n\t ")).toBeNull();
  });

  test("whitespace is collapsed and a short text is kept whole", () => {
    expect(excerptOf("  It  breaks\n\non   save ")).toBe("It breaks on save");
  });

  test("a long text is cut on a word with an ellipsis", () => {
    const text = "word ".repeat(100);
    const excerpt = excerptOf(text) as string;
    expect(excerpt.endsWith("word…")).toBe(true);
    expect(excerpt.length).toBeLessThanOrEqual(141);
    expect(excerptOf("x".repeat(500))).toBe(`${"x".repeat(140)}…`);
  });
});
