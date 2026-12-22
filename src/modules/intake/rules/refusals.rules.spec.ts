import { describe, expect, test } from "bun:test";
import { reasonOf } from "./refusals.rules";

describe("reasonOf", () => {
  test("is the slug of a counted intake code", () => {
    expect(reasonOf("intake.errors.ticket-used")).toBe("ticket-used");
  });
  test("counts no other code", () => {
    expect(reasonOf("intake.errors.origin-refused")).toBeNull();
    expect(reasonOf("errors.internal")).toBeNull();
    expect(reasonOf(undefined)).toBeNull();
  });
});
