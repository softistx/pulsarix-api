import type { Rendered } from "@softistx/mail";
import type { Locale } from "../../i18n/locale";
import { say } from "../../i18n/say";
import { escapeHtml } from "../../mail/escape";
import type { NotificationKind } from "./notifications.model";

export interface DigestItem {
  kind: NotificationKind;
  // Who did it; null when their account is gone.
  actor: string | null;
  issueKey: string;
  issueTitle: string;
}

export interface DigestMail {
  locale: Locale;
  name: string;
  organisation: string;
  // The inbox page of pulsarix-ui.
  link: string;
  items: DigestItem[];
  // Notifications beyond `items`, counted only.
  more: number;
}

// The digest of a member's unread notifications, in their language: our own,
// since janus-mail has none. It names issues, never their content.
export function digestMail(mail: DigestMail): Rendered {
  const t = (key: string, values: Record<string, string | number> = {}) =>
    say(`mail.digest.${key}`, mail.locale, values);
  const lines = mail.items.map((item) =>
    t(`line.${item.kind}`, {
      actor: item.actor ?? t("someone"),
      key: item.issueKey,
      title: item.issueTitle,
    }),
  );
  const count = mail.items.length + mail.more;
  const more = mail.more > 0 ? t("more", { count: mail.more }) : null;
  const hello = t("hello", { name: mail.name });
  const intro = t("intro", { organisation: mail.organisation });
  const action = t("action");
  return {
    subject: t("subject", { count, organisation: mail.organisation }),
    text: [
      hello,
      intro,
      lines.map((line) => `- ${line}`).join("\n"),
      ...(more ? [more] : []),
      `${action}: ${mail.link}`,
    ].join("\n\n"),
    html: [
      `<p>${escapeHtml(hello)}</p>`,
      `<p>${escapeHtml(intro)}</p>`,
      `<ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`,
      ...(more ? [`<p>${escapeHtml(more)}</p>`] : []),
      `<p><a href="${escapeHtml(mail.link)}">${escapeHtml(action)}</a></p>`,
    ].join("\n"),
  };
}
