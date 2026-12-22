import { describe, expect, test } from "bun:test";
import { predefined, version } from "./preset-fields.rules";

describe("preset fields", () => {
  test("title is required, impact shown for bugs", () => {
    expect(predefined("title").required).toBe(true);
    expect(predefined("impact").types).toEqual(["bug"]);
  });

  test("the version options are named in the main language", () => {
    expect(version("fr").newField?.options[0]?.label).not.toBe(
      version("en").newField?.options[0]?.label,
    );
  });
});
