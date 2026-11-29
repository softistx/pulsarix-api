import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { assertInProject, grouped, wantedProject } from "./ids";

describe("grouped", () => {
  test("answers each key in order, empty for a key with no row", () => {
    const rows = [
      { k: "b", n: 1 },
      { k: "a", n: 2 },
      { k: "b", n: 3 },
    ];
    expect(grouped(["a", "b", "c"], rows, (row) => row.k)).toEqual([
      [{ k: "a", n: 2 }],
      [
        { k: "b", n: 1 },
        { k: "b", n: 3 },
      ],
      [],
    ]);
  });

  test("ignores a row of no asked key", () => {
    expect(grouped(["a"], [{ k: "z" }], (row) => row.k)).toEqual([[]]);
  });
});

describe("wantedProject and assertInProject", () => {
  const id = "0123456789abcdef01234567";
  const refusal = () => new Error("wrong");
  test("no project named is no scope, a malformed one is refused", () => {
    expect(wantedProject()).toBeNull();
    expect(wantedProject(null)).toBeNull();
    expect(wantedProject(id)?.toHexString()).toBe(id);
    expect(() => wantedProject("")).toThrow();
    expect(() => assertInProject(new ObjectId(id), "nope", refusal)).toThrow();
  });
  test("the own project and none pass, another throws the refusal", () => {
    const actual = new ObjectId(id);
    expect(() => assertInProject(actual, undefined, refusal)).not.toThrow();
    expect(() => assertInProject(actual, id, refusal)).not.toThrow();
    expect(() =>
      assertInProject(actual, "ffffffffffffffffffffffff", refusal),
    ).toThrow("wrong");
  });
});
