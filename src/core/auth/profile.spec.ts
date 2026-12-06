import { describe, expect, test } from "bun:test";
import {
  languageOf,
  pictureUrlOf,
  profileOfClaims,
  profileOfUser,
  profilePatch,
} from "./profile";

describe("profileOfClaims", () => {
  test("keeps the well formed claims and ignores the others", () => {
    expect(
      profileOfClaims({
        given_name: " Ada ",
        family_name: "Lovelace",
        locale: "fr-CA",
        picture: "https://media.clavix.test/a.png",
      }),
    ).toEqual({
      givenName: "Ada",
      familyName: "Lovelace",
      profileLocale: "fr-CA",
      picture: "https://media.clavix.test/a.png",
    });
    expect(
      profileOfClaims({
        given_name: 3,
        family_name: "  ",
        picture: "javascript:alert(1)",
      }),
    ).toEqual({});
  });
});

describe("profileOfUser", () => {
  test("a null field is a cleared one", () => {
    expect(
      profileOfUser({
        givenName: null,
        familyName: "L",
        locale: null,
        picture: "not a url",
      }),
    ).toEqual({
      givenName: null,
      familyName: "L",
      profileLocale: null,
      picture: null,
    });
  });
});

describe("pictureUrlOf and languageOf", () => {
  test("only an http(s) address is a picture", () => {
    expect(pictureUrlOf("ftp://x/y.png")).toBeUndefined();
    expect(pictureUrlOf("http://localhost:3000/a.png")).toBe(
      "http://localhost:3000/a.png",
    );
  });
  test("a profile tag maps to the app's languages", () => {
    expect(languageOf("fr-CA")).toBe("fr");
    expect(languageOf("EN")).toBe("en");
    expect(languageOf("de")).toBeUndefined();
    expect(languageOf(null)).toBeUndefined();
  });
});

describe("profilePatch", () => {
  const current = { givenName: "Ada", locale: "en" as const };
  test("holds only what differs", () => {
    expect(
      profilePatch(
        current,
        { givenName: "Ada", familyName: "L" },
        {
          language: false,
        },
      ),
    ).toEqual({ familyName: "L" });
  });
  test("the chosen language stays unless the change comes from Clavix", () => {
    const next = { profileLocale: "fr-CA" };
    expect(profilePatch(current, next, { language: false })).toEqual({
      profileLocale: "fr-CA",
    });
    expect(profilePatch(current, next, { language: true })).toEqual({
      profileLocale: "fr-CA",
      locale: "fr",
    });
    expect(profilePatch({}, next, { language: false }).locale).toBe("fr");
  });
  test("a cleared picture is written, an absent one is not", () => {
    expect(
      profilePatch(
        { picture: "https://x/a.png" },
        { picture: null },
        {
          language: false,
        },
      ),
    ).toEqual({ picture: null });
    expect(
      profilePatch({ picture: "https://x/a.png" }, {}, { language: false }),
    ).toEqual({});
  });
});
