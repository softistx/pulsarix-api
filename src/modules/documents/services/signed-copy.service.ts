import { type MailMessage, MailRefused } from "@softistx/mail";
import { ObjectId } from "mongodb";
import { SYSTEM_ACTOR } from "../../../core/shared/actors";
import { newSecretToken } from "../../../core/shared/secret-token";
import { transportCodeOf } from "../../../mail/bumail";
import type { CopyJob } from "../documents.dispatch";
import { signedCopyMail } from "../documents.mail";
import type { DocumentsMongo } from "../documents.mongo";
import type { DocumentSendingDocument } from "../models";
import { attachmentName, MAX_ATTACHMENT, MAX_LINKS } from "../rules";
import type { MailOutcome, SigningMailDeps } from "./sending-mail.service";

export interface Recipient {
  name: string;
  email: string;
  language: string;
}

export interface SignedCopyDeps extends SigningMailDeps {
  // The member, while still one who may manage the organisation.
  manager(organisationId: string, accountId: string): Promise<Recipient | null>;
  read(organisationId: string, key: string): Promise<Uint8Array>;
}

// Mails one recipient the file they signed or sent, attached when the mail
// service takes it, else by a link. A send that fails throws and the queue
// tries again; the marker goes once it left.
export async function sendSignedCopy(
  deps: SignedCopyDeps,
  job: CopyJob,
): Promise<MailOutcome> {
  const organisation = await deps.organisation(
    new ObjectId(job.organisationId),
  );
  if (!organisation || organisation.suspendedAt) return "skipped";
  const tenant = await deps.tenancy.databaseOf(job.organisationId);
  const mongo: DocumentsMongo = tenant.as(SYSTEM_ACTOR);
  const sending = await mongo.db.documentSendings.findById(
    new ObjectId(job.sendingId),
  );
  if (sending?.state !== "signed" || !sending.pendingCopies.includes(job.to)) {
    return "skipped";
  }
  const signer = sending.signers[0];
  const to =
    job.to === "signer"
      ? signer
      : sending.createdBy &&
        (await deps.manager(job.organisationId, String(sending.createdBy)));
  if (!to || !signer) return done(mongo, sending, job, "skipped");
  const file = await deps.read(job.organisationId, sending.signedFileKey ?? "");
  const attached = file.byteLength <= MAX_ATTACHMENT;
  const link = attached ? null : await linkFor(deps, mongo, sending, job);
  const rendered = signedCopyMail({
    language: to.language,
    to: job.to,
    name: to.name,
    signerName: signer.name,
    organisationName: organisation.name,
    documentName: sending.documentName,
    sha256: sending.signedSha256 ?? "",
    link,
  });
  await deliver(deps, {
    from: deps.from,
    to: { name: to.name, address: to.email },
    idempotencyKey: `document-${job.sendingId}-signed-${job.to}`,
    ...rendered,
    ...(attached && {
      attachments: [
        {
          filename: attachmentName(sending.documentName),
          content: file,
          contentType: "application/pdf",
        },
      ],
    }),
  });
  return done(mongo, sending, job, "sent");
}

// The signer gets a link of their own to the signing page; the member, the
// sending's page.
async function linkFor(
  deps: SignedCopyDeps,
  mongo: DocumentsMongo,
  sending: DocumentSendingDocument,
  job: CopyJob,
) {
  if (job.to === "sender") {
    return `${deps.uiOrigin}/documents/${job.sendingId}`;
  }
  const { token, hash } = newSecretToken(job.organisationId);
  await mongo.db.documentSendings.raw.updateOne(
    { _id: sending._id, state: "signed" },
    { $push: { linkHashes: { $each: [hash], $slice: -MAX_LINKS } } },
  );
  return `${deps.uiOrigin}/s/${token}`;
}

async function deliver(deps: SignedCopyDeps, message: MailMessage) {
  try {
    await deps.mailer.send(message);
  } catch (error) {
    // An earlier try was accepted before it could be recorded, with another
    // body (a new link): bumail refuses the reused key.
    if (
      !(error instanceof MailRefused) ||
      transportCodeOf(error) !== "SEND_IDEMPOTENCY_CONFLICT"
    ) {
      throw error;
    }
  }
}

// This recipient waits no longer; the other one's marker stays.
async function done(
  mongo: DocumentsMongo,
  sending: DocumentSendingDocument,
  job: CopyJob,
  outcome: MailOutcome,
) {
  await mongo.db.documentSendings.raw.updateOne(
    { _id: sending._id },
    { $pull: { pendingCopies: job.to } },
  );
  return outcome;
}
