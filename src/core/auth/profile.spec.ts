import { describe, expect, test } from "bun:test";
import { liveProfileOf, pictureUrlOf } from "./profile";

describe("liveProfileOf", () => {
  test("trims the fields and reads a malformed one as unset", () => {
    expect(
      liveProfileOf({
        name: " Ada Lovelace ",
        givenName: " Ada ",
        familyName: "  ",
        locale: "fr-CA",
        picture: "javascript:alert(1)",
      }),
    ).toEqual({
      name: "Ada Lovelace",
      givenName: "Ada",
      familyName: null,
      locale: "fr-CA",
      picture: null,
    });
  });
});

describe("pictureUrlOf", () => {
  test("accepts https, and http only for a local Clavix", () => {
    expect(pictureUrlOf("https://media.clavix.test/a.png")).toBe(
      "https://media.clavix.test/a.png",
    );
    expect(pictureUrlOf("http://localhost:3000/a.png")).toBe(
      "http://localhost:3000/a.png",
    );
    expect(pictureUrlOf("http://media.clavix.test/a.png")).toBeUndefined();
    expect(pictureUrlOf("data:image/png;base64,AAAA")).toBeUndefined();
    expect(pictureUrlOf(42)).toBeUndefined();
  });
});
