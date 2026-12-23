import { expect, test } from "bun:test";
import { MailRefused } from "@softistx/mail";
import { serverMailer } from "./mailer";
import { resolveMailTransport } from "./transport";

const base = { production: false };
const smtp = "smtp://localhost:1026";
// A made-up key: specs never reach bumail.
const key = "bumail_test_key";

test("smtp is the default, even when a key is mounted", () => {
  expect(
    resolveMailTransport({ ...base, mailUrl: smtp, bumailKey: key }),
  ).toEqual({ kind: "smtp", url: smtp });
  expect(
    resolveMailTransport({ production: true, mailUrl: smtp, bumailKey: key }),
  ).toMatchObject({ kind: "smtp" });
});

test("MAIL_TRANSPORT=bumail switches to bumail, beside MAIL_URL", () => {
  expect(
    resolveMailTransport({
      production: true,
      transport: "bumail",
      mailUrl: smtp,
      bumailKey: key,
    }),
  ).toEqual({ kind: "bumail", key });
});

test("MAIL_TRANSPORT=bumail without its key stops", () => {
  expect(() =>
    resolveMailTransport({ ...base, transport: "bumail", mailUrl: smtp }),
  ).toThrow("BUMAIL_API_KEY_FILE");
});

test("console in development with nothing set, refused in production", () => {
  expect(resolveMailTransport(base)).toEqual({ kind: "console" });
  expect(() => resolveMailTransport({ production: true })).toThrow("MAIL_URL");
});

test("serverMailer sends through bumail's sendEmail with the Bearer key", async () => {
  const requests: { url: string; auth: string | null }[] = [];
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      requests.push({
        url: new URL(request.url).pathname,
        auth: request.headers.get("authorization"),
      });
      return Response.json({ data: { sendEmail: { id: "send-1" } } });
    },
  });
  try {
    const mailer = serverMailer({
      ...base,
      transport: "bumail",
      bumailUrl: `http://localhost:${server.port}/graphql`,
      bumailKey: key,
      from: "no-reply@softistx.com",
    });
    await mailer.send({
      to: "ada@example.com",
      subject: "Hello",
      text: "Hi",
      html: "<p>Hi</p>",
    });
    expect(requests).toEqual([{ url: "/graphql", auth: `Bearer ${key}` }]);
  } finally {
    await server.stop(true);
  }
});

test("serverMailer prints in development without a transport", async () => {
  const mailer = serverMailer({
    ...base,
    bumailUrl: "https://bumail.invalid/graphql",
    from: "no-reply@softistx.com",
  });
  const sent = await mailer.send({
    to: "ada@example.com",
    subject: "Hello",
    text: "Hi",
    html: "<p>Hi</p>",
  });
  expect(sent.messageId).toStartWith("console-");
});

// Nothing listens on port 1: the refusal comes before any connection.
test("an address nodemailer refuses is a MailRefused, final", async () => {
  const mailer = serverMailer({
    ...base,
    mailUrl: "smtp://localhost:1",
    bumailUrl: "https://bumail.invalid/graphql",
    from: "no-reply@softistx.com",
  });
  const send = mailer.send({
    from: "no-reply@softistx.com",
    // An unclosed comment: @softistx/mail takes it, nodemailer 11 does not.
    to: { name: "Ada", address: "ada(@example.com" },
    subject: "Hello",
    text: "Hi",
    html: "<p>Hi</p>",
  });
  await expect(send).rejects.toBeInstanceOf(MailRefused);
  await expect(send).rejects.toMatchObject({ transportCode: "EENVELOPE" });
});
