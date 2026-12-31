import { linkClosed, linkNotFound } from "../documents.errors";
import { consentText, evidenceOf } from "../documents.evidence";
import type { DocumentsMongo } from "../documents.mongo";
import { moveSending } from "../documents.records";
import {
  checkedSignature,
  type SignatureInput,
  storeSignedFile,
} from "../documents.signed";
import { removeFile } from "../documents.store";
import type { DocumentSendingDocument } from "../models";
import { LIVE } from "../rules";

export interface Signing {
  mongo: DocumentsMongo;
  sending: DocumentSendingDocument;
  organisationName: string;
  organisationId: string;
  // The hash of the link used: a replaced link signs nothing.
  hash: string;
  ip: string;
  now: Date;
}

// Signs an open sending: the file is made and stored first, then one write on
// the condition that the sending can still be signed. Of two tries, or a
// cancel arriving meanwhile, one wins; a loser's file is removed.
export async function signSending(signing: Signing, input: SignatureInput) {
  const { mongo, sending, organisationId, ip, now } = signing;
  const version = await mongo.db.documentTemplateVersions.findById(
    sending.versionId,
  );
  const signer = sending.signers[0];
  if (!version || !signer) throw linkNotFound();
  const { values, picture } = await checkedSignature(version.fields, input);
  const file = await storeSignedFile({
    organisationId,
    fillableKey: version.fillableKey,
    fields: version.fields,
    values,
    picture,
    evidence: (filledSha256) =>
      evidenceOf(
        {
          language: signer.language,
          sendingId: sending._id.toHexString(),
          documentName: sending.documentName,
          organisationName: signing.organisationName,
          signerName: signer.name,
          signerEmail: signer.email,
          sentAt: sending.sentAt,
          openedAt: sending.openedAt ?? now,
          signedAt: now,
          ip,
          consentText: consentText(signer.language),
          sourceSha256: version.sourceSha256,
        },
        filledSha256,
      ),
  });
  const moved = await moveSending(
    mongo,
    sending._id,
    { state: { $in: LIVE }, expiresAt: { $gt: now }, linkHashes: signing.hash },
    {
      state: "signed",
      signedAt: now,
      openedAt: sending.openedAt ?? now,
      signedFileKey: file.key,
      sourceSha256: version.sourceSha256,
      filledSha256: file.filledSha256,
      signedSha256: file.sha256,
      pendingMail: null,
      pendingCopies: ["signer", "sender"],
    },
    { kind: "signed", at: now, ip },
  );
  if (!moved) {
    await removeFile(organisationId, file.key);
    throw linkClosed();
  }
  return sending._id.toHexString();
}
