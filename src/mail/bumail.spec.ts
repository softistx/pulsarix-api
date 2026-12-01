import { expect, test } from "bun:test";
import {
  type Mailer,
  MailFailure,
  type MailMessage,
  MailRefused,
} from "@softistx/mail";
import { bumailCodeOf, probeBumailKey, reliableBumailMailer } from "./bumail";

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
  new MailFailure("down", { cause: { code, detail: "ada@example.com" } });
const refused = (code: string) =>
  new MailRefused("no", { cause: { code, detail: "ada@example.com" } });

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
  expect(bumailCodeOf(error)).toBe("UNAUTHENTICATED");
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

test("the probe: a forbidden domain means the key stands, 401 rejects it, an outage proves nothing", async () => {
  const probe = async (error: Error) =>
    (await probeBumailKey(scripted(error).mailer)).state;
  expect(await probe(refused("SEND_DOMAIN_FORBIDDEN"))).toBe("valid");
  expect(await probe(refused("UNAUTHENTICATED"))).toBe("rejected");
  expect(await probe(failure("SEND_UNAVAILABLE"))).toBe("unreachable");
  expect(await probe(new MailFailure("timeout"))).toBe("unreachable");
});

test.each(["UNAUTHENTICATED", "FORBIDDEN", "SEND_SCOPE_REQUIRED"])(
  "the probe rejects the key on %s and returns the code",
  async (code) => {
    expect(await probeBumailKey(scripted(refused(code)).mailer)).toEqual({
      state: "rejected",
      code,
    });
  },
);

test("the probe rejects the key on a bare 401", async () => {
  const error = new MailRefused("no", { cause: { status: 401, code: null } });
  expect(await probeBumailKey(scripted(error).mailer)).toEqual({
    state: "rejected",
    code: "HTTP 401",
  });
});

test("the probe sends from invalid.example", async () => {
  const { mailer, seen } = scripted(refused("SEND_DOMAIN_FORBIDDEN"));
  await probeBumailKey(mailer);
  expect(seen[0]?.from).toBe("probe@invalid.example");
});
