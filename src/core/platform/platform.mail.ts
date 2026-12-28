import type { InvitationMessage } from "@softistx/alxia-operators";
import type { Rendered } from "@softistx/mail";
import { say } from "../../i18n/say";
import { escapeHtml } from "../../mail/escape";

export interface OperatorInvitationContext {
  locale: string;
  // The page of pulsarix-ui that accepts it, with the token.
  link: string;
}

// The invitation to operate the platform, in the invitee's language. Its link
// carries the token, and nothing else does.
export function operatorInvitationMail(
  message: InvitationMessage,
  { locale, link }: OperatorInvitationContext,
): Rendered {
  const t = (key: string, values: Record<string, string> = {}) =>
    say(`mail.operator.${key}`, locale, values);
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(message.expiresAt);
  const lines = [
    t("hello"),
    t("body", {
      inviter: message.inviter.name ?? message.inviter.email,
      role: t(`role.${message.role}`),
    }),
    t("expires", { date }),
    t("ignore"),
  ];
  const [hello, body, expires, ignore] = lines.map(escapeHtml);
  const action = t("action");
  return {
    subject: t("subject"),
    text: [lines[0], lines[1], `${action}: ${link}`, lines[2], lines[3]].join(
      "\n\n",
    ),
    html: [
      `<p>${hello}</p>`,
      `<p>${body}</p>`,
      `<p><a href="${escapeHtml(link)}">${escapeHtml(action)}</a></p>`,
      `<p>${expires}</p>`,
      `<p>${ignore}</p>`,
    ].join("\n"),
  };
}
