import { describe, expect, test } from "bun:test";
import { GraphQLError } from "graphql";
import { refusedAt } from "./refusal.utils";

const refusal = new GraphQLError("no", {
  extensions: { code: "fields.errors.archived" },
});

describe("refusedAt", () => {
  test("names the path of a refusal, keeping its code", () => {
    const named = refusedAt(refusal, "issues.1.fields.0") as GraphQLError;
    expect(named.extensions["code"]).toBe("validation.errors.invalid-input");
    expect(named.extensions["fields"]).toMatchObject([
      { path: "issues.1.fields.0", code: "fields.errors.archived" },
    ]);
  });

  test("keeps the error without a path, and what is no refusal", () => {
    expect(refusedAt(refusal, undefined)).toBe(refusal);
    const failure = new Error("store");
    expect(refusedAt(failure, "issues.0")).toBe(failure);
  });
});
