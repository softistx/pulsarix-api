import { describe, expect, test } from "bun:test";
import { testCaptcha } from "~/public-captcha";
import { publicCaptcha, sharedReplayStore } from "./intake.captcha";

const answerTo = async (
  captcha: ReturnType<typeof testCaptcha>,
  scope: string,
) => ({ token: (await captcha.challenge(scope)).token, nonce: "0" });

describe("the public forms' captcha", () => {
  test("accepts a challenge once, for its own link only", async () => {
    const captcha = testCaptcha();
    const answer = await answerTo(captcha, "one");
    expect(await captcha.verify("other", answer)).toBe(false);
    expect(await captcha.verify("one", answer)).toBe(true);
    expect(await captcha.verify("one", answer)).toBe(false);
  });

  test("refuses everything when the replay store cannot be asked", async () => {
    const captcha = publicCaptcha({
      secret: "c".repeat(64),
      store: sharedReplayStore(undefined),
      difficulty: 0,
    });
    const refused = await captcha
      .verify("one", await answerTo(captcha, "one"))
      .catch((error) => error);
    expect(refused.extensions.code).toBe("intake.errors.unavailable");
  });
});
