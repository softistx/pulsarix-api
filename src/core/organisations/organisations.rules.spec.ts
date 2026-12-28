import { describe, expect, test } from "bun:test";
import { organisationChanges, replacedLogo } from "./organisations.rules";

describe("organisationChanges", () => {
  test("a field left out stays", () => {
    expect(organisationChanges({})).toEqual({
      changes: {},
      issues: [],
      bothMarks: false,
    });
  });

  test("setting one mark clears the other, null removes only itself", () => {
    expect(organisationChanges({ logoKey: "abc" }).changes).toEqual({
      logoKey: "abc",
      iconName: null,
    });
    expect(organisationChanges({ iconName: "fas/solid/bug" }).changes).toEqual({
      iconName: "fas/solid/bug",
      logoKey: null,
    });
    expect(organisationChanges({ logoKey: null }).changes).toEqual({
      logoKey: null,
    });
  });

  test("refuses both marks, a badly formed symbol and a null name", () => {
    const both = { logoKey: "abc", iconName: "fas/solid/bug" };
    expect(organisationChanges(both).bothMarks).toBe(true);
    const bad = organisationChanges({ iconName: "bug", name: null });
    expect(bad.issues.map(({ path }) => path).sort()).toEqual([
      "iconName",
      "name",
    ]);
  });
});

describe("replacedLogo", () => {
  test("names the logo the changes leave behind", () => {
    const before = { logoKey: "old" };
    expect(replacedLogo(before, { logoKey: "new" })).toBe("old");
    expect(replacedLogo(before, { logoKey: null })).toBe("old");
    expect(replacedLogo(before, { logoKey: "old" })).toBeNull();
    expect(replacedLogo(before, {})).toBeNull();
    expect(replacedLogo({ logoKey: null }, { logoKey: null })).toBeNull();
  });
});
