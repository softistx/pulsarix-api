import { describe, expect, test } from "bun:test";
import { liveOf } from "./accounts.utils";

describe("liveOf", () => {
  const profiles = {
    profile: async (name: string) => ({
      name,
      givenName: null,
      familyName: null,
      locale: null,
      picture: null,
    }),
  };

  test("reads the live profile of a Clavix viewer", async () => {
    expect(
      await liveOf({ id: "a", sessionId: null }, { profiles }),
    ).toMatchObject({
      name: "a",
    });
  });

  test("skips the read for a janus session", () => {
    expect(liveOf({ id: "a", sessionId: "s" }, { profiles })).toBeNull();
  });
});
