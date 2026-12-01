import { expect, test } from "bun:test";
import { type Mailer, MailFailure, MailRefused } from "@softistx/mail";
import { runMailProbe } from "./mail-probe-run";

const secret = "bumail_secret_key";

function failing(error: Error): Mailer {
  return {
    send: async () => {
      throw error;
    },
  } as Mailer;
}

test("a sent probe prints ok", async () => {
  const mailer = {
    send: async () => ({ messageId: "m-1" }),
  } as unknown as Mailer;
  expect(await runMailProbe(mailer, "ops@example.test")).toEqual({
    line: "ok (id m-1)",
    exitCode: 0,
  });
});

test("a refusal prints refused with its code and nothing the error says", async () => {
  const outcome = await runMailProbe(
    failing(new MailRefused(`key ${secret} rejected`)),
    "ops@example.test",
  );
  expect(outcome.exitCode).toBe(1);
  expect(outcome.line).toStartWith("refused: ");
  expect(outcome.line).not.toContain(secret);
});

test("an outage prints failed with its code and never the cause", async () => {
  const outcome = await runMailProbe(
    failing(new MailFailure(`down at https://x.test/${secret}`)),
    "ops@example.test",
  );
  expect(outcome.exitCode).toBe(1);
  expect(outcome.line).toStartWith("failed: ");
  expect(outcome.line).not.toContain(secret);
  expect(outcome.line).not.toContain("x.test");
});
