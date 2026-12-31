import { describe, expect, test } from "bun:test";
import { wrapped } from "./wrapping.rules";

const length = (line: string) => [...line].length;

describe("wrapped", () => {
  test("cuts between words", () => {
    expect(wrapped("one two three", 7, length)).toEqual(["one two", "three"]);
  });

  test("cuts inside a word wider than a line, losing nothing", () => {
    expect(wrapped("abcdefghij k", 4, length)).toEqual([
      "abcd",
      "efgh",
      "ij k",
    ]);
  });

  test("never cuts a character in two", () => {
    expect(wrapped("𝔸𝔹ℂ", 2, length)).toEqual(["𝔸𝔹", "ℂ"]);
  });
});
