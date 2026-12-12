import { describe, expect, test } from "bun:test";
import type { LiveProfile } from "../../../core/auth/profile";
import { avatarPathOf, firstNameOf } from "./handler.utils";

const profile = (extra: Partial<LiveProfile> = {}): LiveProfile => ({
  name: null,
  givenName: null,
  familyName: null,
  locale: null,
  picture: null,
  ...extra,
});

describe("firstNameOf", () => {
  test("takes the given name, else the first word of the name", () => {
    expect(
      firstNameOf(profile({ givenName: "Ada", familyName: "Lovelace" })),
    ).toBe("Ada");
    expect(firstNameOf(profile({ name: "Grace Hopper" }))).toBe("Grace");
    expect(firstNameOf(profile())).toBeNull();
  });
});

describe("avatarPathOf", () => {
  test("is on the request's own route, and null without a picture", () => {
    expect(avatarPathOf("req1", profile())).toBeNull();
    const path = avatarPathOf(
      "req1",
      profile({ picture: "https://id.example.test/p/1.png" }),
    );
    expect(path).toStartWith("/public/requests/req1/handler-avatar?v=");
    expect(path).not.toContain("example.test");
  });
});
