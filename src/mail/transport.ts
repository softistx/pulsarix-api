export type MailTransport =
  | { kind: "bumail"; key: string }
  | { kind: "smtp"; url: string }
  | { kind: "console" };

export type MailTransportConfig = {
  // MAIL_TRANSPORT: `bumail` switches to bumail's mail API; unset or `smtp`
  // keeps SMTP (the default until bumail confirms the move).
  transport?: "bumail" | "smtp" | undefined;
  mailUrl?: string | undefined;
  bumailKey?: string | undefined;
  production: boolean;
};

// Which transport the server mails with. SMTP through MAIL_URL is the default
// (and the rollback); MAIL_TRANSPORT=bumail switches to bumail's mail API and
// refuses to start without its key. Without MAIL_URL, outside production, the
// console mailer prints each mail; production refuses to start without one.
export function resolveMailTransport(
  config: MailTransportConfig,
): MailTransport {
  const { transport, mailUrl, bumailKey, production } = config;
  if (transport === "bumail") {
    if (!bumailKey)
      throw new Error("MAIL_TRANSPORT=bumail needs BUMAIL_API_KEY_FILE");
    return { kind: "bumail", key: bumailKey };
  }
  if (mailUrl) return { kind: "smtp", url: mailUrl };
  if (production)
    throw new Error("a mail transport is required in production: MAIL_URL");
  return { kind: "console" };
}
