import { describe, expect, test } from "bun:test";
import { parseTextsArgs } from "./texts-args";

const parse = (...argv: string[]) => parseTextsArgs(argv, "usage");

describe("parseTextsArgs", () => {
  test("reads a scope, a language and a file", () => {
    expect(
      parse("--scope", "widget", "--language", "pt-BR", "--file", "a.json"),
    ).toEqual({ scope: "widget", language: "pt-BR", file: "a.json" });
  });

  test("refuses another scope or a bad tag", () => {
    expect(() => parse("--scope", "mail", "--language", "es")).toThrow(
      /--scope/,
    );
    expect(() => parse("--scope", "api", "--language", "nope!")).toThrow(
      /--language/,
    );
  });
});
