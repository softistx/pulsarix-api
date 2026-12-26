import { describe, expect, test } from "bun:test";
import { predefined, version } from "./preset-fields.rules";
import { onlyTypes } from "./type-limit.rules";

describe("preset fields", () => {
  test("title is required, impact shown for bugs", () => {
    expect(predefined("title").required).toBe(true);
    expect(predefined("impact").condition).toEqual(onlyTypes(["bug"]));
  });

  test("the version options are named in the main language", () => {
    expect(version("fr").options[0]?.label).not.toBe(
      version("en").options[0]?.label,
    );
  });
});
