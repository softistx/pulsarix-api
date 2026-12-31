import { describe, expect, test } from "bun:test";
import { hashSecret, newSecretToken, parseSecretToken } from "./secret-token";

const ORGANISATION = "0123456789abcdef01234567";

describe("secret tokens", () => {
  test("a new token parses back to its organisation and the stored hash", () => {
    const { token, hash } = newSecretToken(ORGANISATION);
    expect(token.startsWith(`${ORGANISATION}.`)).toBe(true);
    expect(parseSecretToken(token)).toEqual({
      organisationId: ORGANISATION,
      hash,
    });
    expect(hash).toBe(hashSecret(token.split(".")[1] ?? ""));
    expect(newSecretToken(ORGANISATION).token).not.toBe(token);
  });

  test("anything not spelled like a token is null", () => {
    const { token } = newSecretToken(ORGANISATION);
    const secret = token.split(".")[1] ?? "";
    for (const bad of [
      "",
      "nope",
      `${ORGANISATION}.`,
      `.${secret}`,
      `${ORGANISATION}.short`,
      `${ORGANISATION}.${secret}.extra`,
      `ZZZ${ORGANISATION.slice(3)}.${secret}`,
      `${ORGANISATION.toUpperCase()}.${secret}`,
    ]) {
      expect(parseSecretToken(bad)).toBeNull();
    }
  });
});
