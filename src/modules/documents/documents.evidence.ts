import { say } from "../../i18n/say";
import type { EvidenceContent } from "./documents.pdf";

export interface Signed {
  language: string;
  sendingId: string;
  documentName: string;
  organisationName: string;
  signerName: string;
  signerEmail: string;
  sentAt: Date;
  openedAt: Date;
  signedAt: Date;
  ip: string;
  consentText: string;
  sourceSha256: string;
}

// The sentence a signer accepts, in their language: what their page shows is
// what the evidence page records.
export const consentText = (language: string) =>
  say("document.consent", language);

const utc = (date: Date) =>
  `${date.toISOString().slice(0, 19).replace("T", " ")} UTC`;

// The words of the evidence page, in the signer's language.
export function evidenceOf(
  signed: Signed,
  filledSha256: string,
): EvidenceContent {
  const t = (key: string) => say(`document.evidence.${key}`, signed.language);
  const row = (key: string, value: string) => [t(key), value] as const;
  return {
    title: t("title"),
    subtitle: t("subtitle"),
    rows: [
      row("document", signed.documentName),
      row("organisation", signed.organisationName),
      row("signer", signed.signerName),
      row("email", signed.signerEmail),
      row("sent", utc(signed.sentAt)),
      row("opened", utc(signed.openedAt)),
      row("signed", utc(signed.signedAt)),
      row("ip", signed.ip),
      row("consent", signed.consentText),
      row("source", signed.sourceSha256),
      row("filled", filledSha256),
      row("reference", signed.sendingId),
    ],
    footnote: t("footnote"),
  };
}
