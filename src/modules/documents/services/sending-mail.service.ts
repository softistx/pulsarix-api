import { type Mailer, MailRefused } from "@softistx/mail";
import { ObjectId } from "mongodb";
import type { AppTenancy } from "../../../config/db";
import { SYSTEM_ACTOR } from "../../../core/shared/actors";
import { newSecretToken } from "../../../core/shared/secret-token";
import { transportCodeOf } from "../../../mail/bumail";
import type { MailJob } from "../documents.dispatch";
import { signingMail } from "../documents.mail";
import type { DocumentsMongo } from "../documents.mongo";
import { recordSent } from "../documents.records";
import { isOpen, LIVE, MAX_LINKS } from "../rules";

export interface SigningMailDeps {
  organisation(id: ObjectId): Promise<{
    name: string;
    suspendedAt?: Date | null | undefined;
  } | null>;
  tenancy: Pick<AppTenancy, "databaseOf">;
  mailer: Mailer;
  from: { name: string; address: string };
  uiOrigin: string;
  clock: () => Date;
}

export type MailOutcome = "sent" | "skipped";

// Sends the e-mail a sending waits for, with a link of its own: only the
// token's hash is stored, so each e-mail makes one, and the earlier ones keep
// working. A send that fails throws and the queue tries again.
export async function sendSigningMail(
  deps: SigningMailDeps,
  job: MailJob,
): Promise<MailOutcome> {
  const organisation = await deps.organisation(
    new ObjectId(job.organisationId),
  );
  if (!organisation || organisation.suspendedAt) return "skipped";
  const tenant = await deps.tenancy.databaseOf(job.organisationId);
  const mongo: DocumentsMongo = tenant.as(SYSTEM_ACTOR);
  const _id = new ObjectId(job.sendingId);
  const sending = await mongo.db.documentSendings.findById(_id);
  const pending = sending?.pendingMail;
  const signer = sending?.signers[0];
  if (!sending || !signer || pending?.no !== job.mail) return "skipped";
  if (!isOpen(sending, deps.clock())) return "skipped";

  const { token, hash } = newSecretToken(job.organisationId);
  // The driver's own update: the package's `updateMany` does not name `$push`.
  const stored = await mongo.db.documentSendings.raw.updateOne(
    { _id, "pendingMail.no": job.mail, state: { $in: [...LIVE] } },
    { $push: { linkHashes: { $each: [hash], $slice: -MAX_LINKS } } },
  );
  if (stored.modifiedCount === 0) return "skipped";
  try {
    await deps.mailer.send({
      from: deps.from,
      to: { name: signer.name, address: signer.email },
      idempotencyKey: `document-${job.sendingId}-${job.mail}`,
      ...signingMail({
        language: signer.language,
        kind: pending.kind,
        organisationName: organisation.name,
        documentName: sending.documentName,
        signerName: signer.name,
        message: sending.message,
        link: `${deps.uiOrigin}/s/${token}`,
        expiresAt: sending.expiresAt,
      }),
    });
  } catch (error) {
    // An earlier try was accepted before it could be recorded: this one has
    // another link, hence another body, and bumail refuses the reused key.
    if (
      !(error instanceof MailRefused) ||
      transportCodeOf(error) !== "SEND_IDEMPOTENCY_CONFLICT"
    ) {
      throw error;
    }
  }
  await recordSent(mongo, _id, job.mail, deps.clock());
  return "sent";
}
