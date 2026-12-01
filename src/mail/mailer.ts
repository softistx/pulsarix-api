import type { Mailer } from "@softistx/mail";
import { createBumailMailer } from "@softistx/mail-bumail";
import { createSmtpMailer } from "@softistx/mail-smtp";
import nodemailer from "nodemailer";
import { reliableBumailMailer } from "./bumail";
import { createConsoleMailer } from "./console-mailer";
import { type MailTransportConfig, resolveMailTransport } from "./transport";

export type ServerMailerConfig = MailTransportConfig & {
  bumailUrl: string;
  from: string;
};

// The mailer the server sends with (resolveMailTransport picks it):
// - SMTP through MAIL_URL (smtp:// or smtps://, credentials in the URL), the
//   default, the rollback and what development's Mailpit takes on port 1026;
// - bumail's mail API (`sendEmail`, BUMAIL_API_URL with the `mail:send`
//   service key from BUMAIL_API_KEY_FILE) when MAIL_TRANSPORT=bumail;
// - without either, outside production, the console mailer, which prints each
//   mail.
export function serverMailer(config: ServerMailerConfig): Mailer {
  const transport = resolveMailTransport(config);
  switch (transport.kind) {
    case "bumail":
      return reliableBumailMailer(
        createBumailMailer({
          url: config.bumailUrl,
          key: transport.key,
          from: config.from,
        }),
      );
    case "smtp":
      return createSmtpMailer({
        transporter: nodemailer.createTransport(transport.url),
      });
    case "console":
      return createConsoleMailer();
  }
}
