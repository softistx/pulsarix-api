import { describe, expect, test } from "bun:test";
import {
  afterDue,
  encodeDue,
  NO_DUE,
  scopeMatch,
} from "./dashboard.assigned.utils";

const id = "0123456789abcdef01234567";

describe("assigned utils", () => {
  test("a due cursor reads back on the same day only", () => {
    const cursor = encodeDue(NO_DUE, id, "2027-01-01");
    expect(afterDue(cursor, "2027-01-01").$or).toHaveLength(2);
    expect(() => afterDue(cursor, "2027-01-02")).toThrow();
    expect(() => afterDue("nope", "2027-01-01")).toThrow();
  });

  test("no search and no project narrow nothing", () => {
    expect(scopeMatch({ search: "  " })).toEqual({});
    expect(() => scopeMatch({ search: "x".repeat(201) })).toThrow();
  });
});
