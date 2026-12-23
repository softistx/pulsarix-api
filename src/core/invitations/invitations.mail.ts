import type { Rendered } from "@softistx/mail";
import type { Locale } from "../../i18n/locale";
import { say } from "../../i18n/say";
import { escapeHtml } from "../../mail/escape";
import type { Role } from "../access";

export interface InvitationMail {
  locale: Locale;
  // Whom it greets, and the organisation that invites them.
  name: string;
  organisation: string;
  role: Role;
  // The page of pulsarix-ui that accepts it, with the token.
  link: string;
  // When the link stops working.
  expiresAt: Date;
}

// The invitation mail, in the recipient's language: our own, since janus-mail
// has no invitation. Its link carries the token, and nothing else does.
export function invitationMail(mail: InvitationMail): Rendered {
  const t = (key: string, values: Record<string, string> = {}) =>
    say(`mail.invitation.${key}`, mail.locale, values);
  const date = new Intl.DateTimeFormat(mail.locale, {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(mail.expiresAt);
  const lines = [
    t("hello", { name: mail.name }),
    t("body", {
      organisation: mail.organisation,
      role: t(`role.${mail.role}`),
    }),
    t("expires", { date }),
    t("ignore"),
  ];
  const [hello, body, expires, ignore] = lines.map(escapeHtml);
  const action = t("action");
  return {
    subject: t("subject", { organisation: mail.organisation }),
    text: [
      lines[0],
      lines[1],
      `${action}: ${mail.link}`,
      lines[2],
      lines[3],
    ].join("\n\n"),
    html: [
      `<p>${hello}</p>`,
      `<p>${body}</p>`,
      `<p><a href="${escapeHtml(mail.link)}">${escapeHtml(action)}</a></p>`,
      `<p>${expires}</p>`,
      `<p>${ignore}</p>`,
    ].join("\n"),
  };
}
