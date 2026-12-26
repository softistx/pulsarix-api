import { describe, expect, test } from "bun:test";
import type { SubmittedReport } from "../rules/submit-input.rules";
import { withoutUnasked } from "./unasked.utils";

const sent = {
  report: {
    title: "T",
    description: "text",
    impact: "minor",
  } as SubmittedReport & { impact: "minor" },
  email: "a@example.com",
  files: [{} as never],
};

describe("withoutUnasked", () => {
  test("drops what the form's conditions hid", () => {
    const unasked = ["description", "impact", "email", "attachments"] as const;
    const kept = withoutUnasked(sent, [...unasked], false);
    expect(kept).toMatchObject({
      report: { title: "T", description: "", impact: null },
      email: null,
      files: [],
    });
  });

  test("keeps the rest, and an identified reporter's address", () => {
    expect(withoutUnasked(sent, [], false)).toEqual(sent);
    expect(withoutUnasked(sent, ["email"], true).email).toBe("a@example.com");
  });
});
