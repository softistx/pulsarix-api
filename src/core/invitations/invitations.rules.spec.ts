import { describe, expect, test } from "bun:test";
import { checkViewer } from "./invitations.rules";

const refusal = (email: string, emailVerified: boolean) => {
  try {
    checkViewer({ email, emailVerified }, "Ada@Pulsarix.test ");
  } catch (error) {
    return (error as { extensions: { code: string } }).extensions.code;
  }
  return null;
};

describe("checkViewer", () => {
  test("the invited address, proved, passes whatever its case and spaces", () => {
    expect(refusal(" ada@pulsarix.test", true)).toBeNull();
  });

  test("an unproved address is refused, even the invited one", () => {
    expect(refusal("ada@pulsarix.test", false)).toBe(
      "auth.errors.email-unverified",
    );
  });

  test("another address is refused as an invalid invitation", () => {
    expect(refusal("bob@pulsarix.test", true)).toBe(
      "invitations.errors.invalid",
    );
  });
});
