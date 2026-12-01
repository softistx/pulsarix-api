import { expect, test } from "bun:test";
import {
  type Mailer,
  MailFailure,
  type MailMessage,
  MailRefused,
} from "@softistx/mail";
import {
  logTransportCode,
  reliableBumailMailer,
  transportCodeOf,
} from "./bumail";

const message: MailMessage = {
  from: "noreply@pulsarix.test",
  to: "ada@example.com",
  subject: "s",
  text: "t",
  html: "<p>t</p>",
};
const fast = { baseDelayMs: 1, maxDelayMs: 2 };

// A mailer that throws what it is given, in order, then succeeds; records the
// messages it saw.
const scripted = (...errors: Error[]) => {
  const seen: MailMessage[] = [];
  const mailer: Mailer = {
    async send(m: MailMessage) {
      seen.push(m);
      const error = errors.shift();
      if (error) throw error;
      return { id: "ok" } as never;
    },
    sendBatch: async () => [],
  } as never;
  return { mailer, seen };
};
const failure = (code: string) =>
  new MailFailure("down", { transportCode: code });
const refused = (code: string) =>
  new MailRefused("no", { transportCode: code });

test("a MailFailure is retried, one idempotencyKey for every try", async () => {
  const { mailer, seen } = scripted(
    failure("SEND_RATE_LIMITED"),
    failure("SEND_UNAVAILABLE"),
  );
  await reliableBumailMailer(mailer, fast).send(message);
  expect(seen).toHaveLength(3);
  const keys = new Set(seen.map((m) => m.idempotencyKey));
  expect(keys.size).toBe(1);
  expect([...keys][0]).toBeTruthy();
});

test("a MailRefused is never retried", async () => {
  const { mailer, seen } = scripted(refused("SEND_TOO_LARGE"));
  await expect(
    reliableBumailMailer(mailer, fast).send(message),
  ).rejects.toBeInstanceOf(MailRefused);
  expect(seen).toHaveLength(1);
});

test("a rejected key (UNAUTHENTICATED) is a MailRefused, never retried", async () => {
  const { mailer, seen } = scripted(refused("UNAUTHENTICATED"));
  const error = await reliableBumailMailer(mailer, fast)
    .send(message)
    .catch((e: unknown) => e);
  expect(error).toBeInstanceOf(MailRefused);
  expect(transportCodeOf(error)).toBe("UNAUTHENTICATED");
  expect(seen).toHaveLength(1);
});

test("an idempotencyKey the caller set is kept", async () => {
  const { mailer, seen } = scripted();
  await reliableBumailMailer(mailer, fast).send({
    ...message,
    idempotencyKey: "reset/42",
  });
  expect(seen[0]?.idempotencyKey).toBe("reset/42");
});

test("logTransportCode logs the code only, never the message or the detail", () => {
  const lines: string[] = [];
  const log = (m: string) => lines.push(m);
  const error = new MailFailure("down for ada@example.com", {
    transportCode: "HTTP_503",
  });
  logTransportCode(log, "mail failed", error);
  logTransportCode(log, "mail failed", new Error("boom"));
  expect(lines).toEqual(["mail failed (HTTP_503)"]);
});
