import { describe, expect, test } from "bun:test";
import { splitIssueKey } from "./key.utils";

describe("splitIssueKey", () => {
  test("splits the project key and the number, whatever the case", () => {
    expect(splitIssueKey(" abc-12 ")).toEqual({
      projectKey: "ABC",
      number: 12,
    });
  });

  test("refuses what is not a key", () => {
    for (const key of ["ABC", "ABC-", "-12", "ABC-x", ""]) {
      expect(splitIssueKey(key)).toBeNull();
    }
  });
});
