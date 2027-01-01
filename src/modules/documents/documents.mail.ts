import type { Rendered } from "@softistx/mail";
import { bodyText, subjectName } from "../../core/shared/subject-name";
import { say } from "../../i18n/say";
import { escapeHtml } from "../../mail/escape";
import type { CopyRecipient, MailKind } from "./models";

export interface SigningMail {
  language: string;
  kind: MailKind;
  organisationName: string;
  documentName: string;
  signerName: string;
  // The sender's own words: printed in an invitation, not in a reminder.
  message?: string | null | undefined;
  // The signing page, its token in the path.
  link: string;
  expiresAt: Date;
}

// The e-mail that carries a signer's link, in the signer's language. The names
// the team typed are kept on one line and never turned into links: the person
// who receives it is outside the organisation. The same goes for the sender's
// message, set apart from our own lines.
export function signingMail(mail: SigningMail): Rendered {
  const values = {
    organisation: subjectName(mail.organisationName),
    document: subjectName(mail.documentName),
    name: subjectName(mail.signerName),
    date: new Intl.DateTimeFormat(mail.language, {
      dateStyle: "long",
      timeZone: "UTC",
    }).format(mail.expiresAt),
  };
  const t = (key: string) => say(`mail.document.${key}`, mail.language, values);
  const before = [t("hello"), t(mail.kind)];
  const after = [t("expires"), t("ignore")];
  const paragraph = (line: string) => `<p>${escapeHtml(line)}</p>`;
  const message =
    mail.kind === "invitation" && mail.message ? bodyText(mail.message) : null;
  const quoted = (text: string) =>
    `<blockquote>${escapeHtml(text).replaceAll("\n", "<br>")}</blockquote>`;
  return {
    subject: t(`subject.${mail.kind}`),
    text: [
      ...before,
      ...(message ? [message] : []),
      `${t("action")}: ${mail.link}`,
      ...after,
    ].join("\n\n"),
    html: [
      ...before.map(paragraph),
      ...(message ? [quoted(message)] : []),
      `<p><a href="${escapeHtml(mail.link)}">${escapeHtml(t("action"))}</a></p>`,
      ...after.map(paragraph),
    ].join("\n"),
  };
}

export interface SignedCopyMail {
  language: string;
  to: CopyRecipient;
  name: string;
  signerName: string;
  organisationName: string;
  documentName: string;
  sha256: string;
  // Where to fetch a file too large to attach.
  link: string | null;
}

// The e-mail that delivers a signed file, to the signer or to the member who
// sent it. It gives the whole file's SHA-256, which the file cannot hold.
export function signedCopyMail(mail: SignedCopyMail): Rendered {
  const values = {
    organisation: subjectName(mail.organisationName),
    document: subjectName(mail.documentName),
    name: subjectName(mail.name),
    signer: subjectName(mail.signerName),
  };
  const t = (key: string) =>
    say(`mail.document.signed.${key}`, mail.language, values);
  const before = [
    say("mail.document.hello", mail.language, values),
    t(mail.to),
    t(mail.link === null ? "attached" : "tooLarge"),
  ];
  const after = [`${t("fingerprint")} ${mail.sha256}`];
  const paragraph = (line: string) => `<p>${escapeHtml(line)}</p>`;
  const action = mail.link;
  return {
    subject: t("subject"),
    text: [
      ...before,
      ...(action ? [`${t("action")}: ${action}`] : []),
      ...after,
    ].join("\n\n"),
    html: [
      ...before.map(paragraph),
      ...(action
        ? [
            `<p><a href="${escapeHtml(action)}">${escapeHtml(t("action"))}</a></p>`,
          ]
        : []),
      ...after.map(paragraph),
    ].join("\n"),
  };
}
