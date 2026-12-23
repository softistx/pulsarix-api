import type { Rendered } from "@softistx/mail";
import type { Locale } from "../../i18n/locale";
import { say } from "../../i18n/say";
import { escapeHtml } from "../../mail/escape";
import { subjectName } from "./utils/subject.utils";

export interface TrackingMail {
  locale: Locale;
  // The project the report was sent to: set by the team, never by the sender.
  projectName: string;
  // The tracking page, its token in the path.
  link: string;
}

// The e-mail that carries the tracking link to the reporter. It repeats nothing
// the sender typed (the address may not be theirs): only the project's name.
export function trackingMail(mail: TrackingMail): Rendered {
  const t = (key: string) =>
    say(`mail.tracking.${key}`, mail.locale, { project: mail.projectName });
  return {
    subject: say("mail.tracking.subject", mail.locale, {
      project: subjectName(mail.projectName),
    }),
    text: [t("body"), `${t("follow")} ${mail.link}`, t("ignore")].join("\n\n"),
    html: [
      `<p>${escapeHtml(t("body"))}</p>`,
      `<p>${escapeHtml(t("follow"))} <a href="${escapeHtml(mail.link)}">${escapeHtml(mail.link)}</a></p>`,
      `<p>${escapeHtml(t("ignore"))}</p>`,
    ].join("\n"),
  };
}

export interface ReporterMail {
  locale: Locale;
  projectName: string;
  // The team's public replies since the last e-mail, oldest first. Empty for
  // a tracking report: the e-mail says there are replies and links to the page.
  replies: string[];
  // How many replies there are (the list above may be left empty).
  replyCount: number;
  // The public state the request is in, when it changed since the last e-mail.
  state: "received" | "inProgress" | "resolved" | "declined" | null;
  declineReason: string | null;
  // The tracking page or the host page; null when there is none to link.
  link: string | null;
  unsubscribe: string;
}

// The one e-mail of a batch (A19): the replies and the state change since the
// last one. It never repeats the report's own title or text (the address may
// not be the sender's); the team's replies are shown only to an identified
// reporter, whose address the host vouched for.
export function reporterMail(mail: ReporterMail): Rendered {
  const t = (key: string, values: Record<string, string | number> = {}) =>
    say(`mail.reporter.${key}`, mail.locale, values);
  const lines: string[] = [t("intro", { project: mail.projectName })];
  if (mail.replyCount > 0) {
    const count = { count: mail.replyCount };
    if (mail.replies.length > 0) {
      lines.push(t("replies", count), ...mail.replies.map((r) => `> ${r}`));
    } else {
      lines.push(t("repliesLinked", count));
    }
  }
  if (mail.state) {
    lines.push(t("state", { state: t(`states.${mail.state}`) }));
    if (mail.declineReason) {
      lines.push(t("reason", { reason: mail.declineReason }));
    }
  }
  const [open, stop] = [t("open"), t("unsubscribe")];
  const tail = [
    ...(mail.link ? [`${open} ${mail.link}`] : []),
    `${stop} ${mail.unsubscribe}`,
  ];
  const html = [
    ...lines.map((line) =>
      line.startsWith("> ")
        ? `<blockquote>${escapeHtml(line.slice(2))}</blockquote>`
        : `<p>${escapeHtml(line)}</p>`,
    ),
    ...(mail.link
      ? [
          `<p>${escapeHtml(open)} <a href="${escapeHtml(mail.link)}">${escapeHtml(mail.link)}</a></p>`,
        ]
      : []),
    `<p>${escapeHtml(stop)} <a href="${escapeHtml(mail.unsubscribe)}">${escapeHtml(mail.unsubscribe)}</a></p>`,
  ].join("\n");
  return {
    subject: say("mail.reporter.subject", mail.locale, {
      project: subjectName(mail.projectName),
    }),
    text: [...lines, ...tail].join("\n\n"),
    html,
  };
}
