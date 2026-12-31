import type { Rendered } from "@softistx/mail";
import { subjectName } from "../../core/shared/subject-name";
import { say } from "../../i18n/say";
import { escapeHtml } from "../../mail/escape";
import type { MailKind } from "./models";

export interface SigningMail {
  language: string;
  kind: MailKind;
  organisationName: string;
  documentName: string;
  signerName: string;
  // The signing page, its token in the path.
  link: string;
  expiresAt: Date;
}

// The e-mail that carries a signer's link, in the signer's language. The names
// the team typed are kept on one line and never turned into links: the person
// who receives it is outside the organisation.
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
  return {
    subject: t(`subject.${mail.kind}`),
    text: [...before, `${t("action")}: ${mail.link}`, ...after].join("\n\n"),
    html: [
      ...before.map(paragraph),
      `<p><a href="${escapeHtml(mail.link)}">${escapeHtml(t("action"))}</a></p>`,
      ...after.map(paragraph),
    ].join("\n"),
  };
}
