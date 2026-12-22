import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { sealIdentitySecret } from "./identity-secrets.utils";
import { reporterKeyOf, verifyIdentity } from "./identity-token.utils";

const secret = "s".repeat(43);
const key = {
  id: "k1",
  publicKey: "pk_test",
  identitySecret: sealIdentitySecret(secret, "k1"),
};
const now = new Date("2026-01-01T00:00:00Z");
const iat = now.getTime() / 1000;
const tokenOf = (claims: object) => {
  const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signed = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${signed}`;
};
const claims = { sub: "u1", aud: "pk_test", iat, exp: iat + 3600 };

describe("verifyIdentity", () => {
  test("a good token names its reporter", () => {
    expect(verifyIdentity(tokenOf(claims), key, now)).toMatchObject({
      reporterKey: reporterKeyOf("k1", "u1"),
      reporterName: null,
      email: null,
    });
  });
  test("another audience, a bad signature and no secret are refused", () => {
    const other = tokenOf({ ...claims, aud: "pk_other" });
    expect(() => verifyIdentity(other, key, now)).toThrow();
    expect(() => verifyIdentity(`${tokenOf(claims)}x`, key, now)).toThrow();
    expect(() =>
      verifyIdentity(tokenOf(claims), { ...key, identitySecret: null }, now),
    ).toThrow();
  });
});
