import type { Mailer } from "@softistx/mail";
import type { ServerMailerConfig } from "../mail/mailer";
import { serverMailer } from "../mail/mailer";
import { env } from "./env";

// What the mailer is built from: the server's env, shared by the mailer and
// the boot probe of the bumail key (src/server.ts).
export const mailConfig: ServerMailerConfig = {
  transport: env.MAIL_TRANSPORT,
  mailUrl: env.MAIL_URL,
  bumailUrl: env.BUMAIL_API_URL,
  bumailKey: env.BUMAIL_API_KEY,
  from: env.MAIL_FROM,
  production: Bun.env.NODE_ENV === "production",
};

// The mailer the API sends with: SMTP through MAIL_URL by default, bumail's
// mail API when MAIL_TRANSPORT=bumail, the console without either outside
// production (src/mail/mailer.ts).
export const mailer: Mailer = serverMailer(mailConfig);
