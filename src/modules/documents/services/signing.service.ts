import { ObjectId } from "mongodb";
import type { AppTenancy, CoreMongo } from "../../../config/db";
import { publicOrganisationOf } from "../../../core/organisations";
import { SYSTEM_ACTOR } from "../../../core/shared/actors";
import { parseSecretToken } from "../../../core/shared/secret-token";
import type { CopyDispatch } from "../documents.dispatch";
import { linkClosed, linkNotFound } from "../documents.errors";
import { consentText } from "../documents.evidence";
import type { DocumentsMongo } from "../documents.mongo";
import { moveSending } from "../documents.records";
import type { SignatureInput } from "../documents.signed";
import { readFile } from "../documents.store";
import { isOpen, LIVE, MAX_REASON, stateAt } from "../rules";
import { signSending } from "./signature.service";

export interface SigningDeps {
  core: Pick<CoreMongo, "db">;
  tenancy: Pick<AppTenancy, "databaseOf">;
  // Spends one try of the address, or refuses. Always before anything is read.
  count: (ip: string) => Promise<void>;
  clock: () => Date;
  // Queues the copies of a signed file.
  dispatchCopy: CopyDispatch;
}

// What the signer may do with the link they received, and nothing else: the
// token names one sending of one organisation.
export class SigningService {
  constructor(private readonly deps: SigningDeps) {}

  // The signer's page. The first reading marks the sending opened, once.
  async open(token: string, ip: string) {
    await this.deps.count(ip);
    const { mongo, sending, organisation } = await this.find(token);
    const now = this.deps.clock();
    const open = isOpen(sending, now);
    if (open && sending.state === "sent") {
      await moveSending(
        mongo,
        sending._id,
        { state: "sent", expiresAt: { $gt: now } },
        { state: "opened", openedAt: now },
        { kind: "opened", at: now, ip },
      );
    }
    const version = open
      ? await mongo.db.documentTemplateVersions.findById(sending.versionId)
      : null;
    return {
      state: open ? ("opened" as const) : stateAt(sending, now),
      organisationName: organisation.name,
      organisation: publicOrganisationOf(organisation),
      documentName: sending.documentName,
      signerName: sending.signers[0]?.name ?? "",
      signerLanguage: sending.signers[0]?.language ?? "",
      sentAt: sending.sentAt,
      expiresAt: sending.expiresAt,
      declinedAt: sending.declinedAt,
      signedAt: sending.signedAt ?? null,
      // What signing accepts, as the evidence page records it.
      consentText: consentText(sending.signers[0]?.language ?? "en"),
      pageCount: version?.pageCount ?? null,
      fields: version?.fields ?? [],
    };
  }

  // Whose logo the signer's page shows: every link the page answers, closed
  // ones included.
  async organisationOfLink(token: string, ip: string) {
    await this.deps.count(ip);
    const { organisationId } = await this.find(token);
    return organisationId;
  }

  // The fillable PDF of the sending while it can be signed, then the signed
  // file until the link ends.
  async file(token: string, ip: string) {
    await this.deps.count(ip);
    const { mongo, sending, organisationId } = await this.find(token);
    const now = this.deps.clock();
    const { state, expiresAt, signedFileKey } = sending;
    if (state === "signed" && expiresAt > now && signedFileKey) {
      return readFile(organisationId, signedFileKey);
    }
    if (!isOpen(sending, now)) throw linkClosed();
    const version = await mongo.db.documentTemplateVersions.findById(
      sending.versionId,
    );
    if (!version) throw linkNotFound();
    return readFile(organisationId, version.fillableKey);
  }

  // The values and the picture make the signed file; they are kept nowhere
  // else.
  async sign(token: string, input: SignatureInput, ip: string) {
    await this.deps.count(ip);
    const found = await this.find(token);
    const now = this.deps.clock();
    if (!isOpen(found.sending, now)) throw linkClosed();
    const sendingId = await signSending(
      { ...found, organisationName: found.organisation.name, ip, now },
      input,
    );
    const { organisationId } = found;
    await this.deps.dispatchCopy({ organisationId, sendingId, to: "signer" });
    await this.deps.dispatchCopy({ organisationId, sendingId, to: "sender" });
  }

  async decline(token: string, reason: string | null | undefined, ip: string) {
    await this.deps.count(ip);
    const { mongo, sending } = await this.find(token);
    const now = this.deps.clock();
    const moved = await moveSending(
      mongo,
      sending._id,
      { state: { $in: LIVE }, expiresAt: { $gt: now } },
      {
        state: "declined",
        declinedAt: now,
        declineReason: reason?.trim().slice(0, MAX_REASON) || null,
        pendingMail: null,
      },
      { kind: "declined", at: now, ip },
    );
    if (!moved) throw linkClosed();
  }

  // Unknown, replaced, cancelled, or a suspended organisation: one answer.
  private async find(token: string) {
    const parsed = parseSecretToken(token);
    if (!parsed) throw linkNotFound();
    const { organisationId, hash } = parsed;
    const organisation = await this.deps.core.db.organisations.findById(
      new ObjectId(organisationId),
    );
    if (!organisation || organisation.suspendedAt) throw linkNotFound();
    const tenant = await this.deps.tenancy.databaseOf(organisationId);
    const mongo: DocumentsMongo = tenant.as(SYSTEM_ACTOR);
    const sending = await mongo.db.documentSendings.findFirst({
      linkHashes: hash,
    });
    if (!sending || sending.state === "cancelled") throw linkNotFound();
    return { mongo, sending, organisation, organisationId, hash };
  }
}
