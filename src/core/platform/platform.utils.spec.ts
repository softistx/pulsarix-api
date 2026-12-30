import { describe, expect, test } from "bun:test";
import { logFilterOf } from "./platform.utils";

describe("logFilterOf", () => {
  test("nothing given filters nothing", () => {
    expect(logFilterOf({})).toEqual({});
    expect(
      logFilterOf({ actor: null, actors: null, action: "", tenantIds: [] }),
    ).toEqual({});
  });

  test("a single value and a list are passed on", () => {
    expect(
      logFilterOf({ actor: "a", actions: ["x", "y"], tenantIds: ["t"] }),
    ).toEqual({ actor: "a", action: ["x", "y"], tenantId: ["t"] });
  });

  test("the list wins over the single value, an empty one too", () => {
    expect(
      logFilterOf({ actor: "a", actors: ["b"], action: "x", actions: [] }),
    ).toEqual({ actor: ["b"] });
  });

  test("a null list leaves the single value", () => {
    expect(logFilterOf({ tenantId: "t", tenantIds: null })).toEqual({
      tenantId: "t",
    });
  });
});
