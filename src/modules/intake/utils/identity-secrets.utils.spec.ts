import { describe, expect, test } from "bun:test";
import {
  newIdentitySecret,
  openIdentitySecret,
  openTrackingToken,
  sealIdentitySecret,
  sealTrackingToken,
} from "./identity-secrets.utils";

describe("the sealed secrets of a widget key", () => {
  test("an identity secret opens for its own key only", () => {
    const secret = newIdentitySecret();
    const sealed = sealIdentitySecret(secret, "k1");
    expect(sealed).not.toContain(secret);
    expect(openIdentitySecret(sealed, "k1")).toBe(secret);
    expect(openIdentitySecret(sealed, "k2")).toBeNull();
  });
  test("a tracking token is not an identity secret", () => {
    const sealed = sealTrackingToken("token", "k1");
    expect(openTrackingToken(sealed, "k1")).toBe("token");
    expect(openIdentitySecret(sealed, "k1")).toBeNull();
  });
});
