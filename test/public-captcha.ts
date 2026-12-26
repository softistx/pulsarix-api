import { memoryReplayStore } from "@softistx/captcha";
import { publicCaptcha } from "../src/modules/intake/intake.captcha";

// The public forms' captcha in specs: no work to find a nonce, the challenge
// still signed, bound to its link and answered once.
export const testCaptcha = () =>
  publicCaptcha({
    secret: "c".repeat(64),
    store: memoryReplayStore(),
    difficulty: 0,
  });
