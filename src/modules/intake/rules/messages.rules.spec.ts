import { describe, expect, test } from "bun:test";
import { MAX_MESSAGE } from "../models";
import { messageBody } from "./messages.rules";

describe("messageBody", () => {
  test("is the text trimmed, control characters out", () => {
    expect(messageBody("  hi\u0000 ")).toBe("hi");
  });
  test("an empty or too long message is refused", () => {
    expect(() => messageBody("   ")).toThrow();
    expect(() => messageBody("a".repeat(MAX_MESSAGE + 1))).toThrow();
  });
});
