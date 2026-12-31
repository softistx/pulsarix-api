import { ObjectId } from "mongodb";
import type { AppTenancy, CoreMongo } from "../../../config/db";
import { SYSTEM_ACTOR } from "../../../core/shared/actors";
import { parseSecretToken } from "../../../core/shared/secret-token";
import { linkClosed, linkNotFound } from "../documents.errors";
import type { DocumentsMongo } from "../documents.mongo";
import { moveSending } from "../documents.records";
import { readFile } from "../documents.store";
import { isOpen, LIVE, MAX_REASON, stateAt } from "../rules";

export interface SigningDeps {
  core: Pick<CoreMongo, "db">;
  tenancy: Pick<AppTenancy, "databaseOf">;
  // Spends one try of the address, or refuses. Always before anything is read.
  count: (ip: string) => Promise<void>;
  clock: () => Date;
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
      documentName: sending.documentName,
      signerName: sending.signers[0]?.name ?? "",
      signerLanguage: sending.signers[0]?.language ?? "",
      sentAt: sending.sentAt,
      expiresAt: sending.expiresAt,
      declinedAt: sending.declinedAt,
      pageCount: version?.pageCount ?? null,
      fields: version?.fields ?? [],
    };
  }

  // The fillable PDF of the sending, while it can still be signed.
  async file(token: string, ip: string) {
    await this.deps.count(ip);
    const { mongo, sending, organisationId } = await this.find(token);
    if (!isOpen(sending, this.deps.clock())) throw linkClosed();
    const version = await mongo.db.documentTemplateVersions.findById(
      sending.versionId,
    );
    if (!version) throw linkNotFound();
    return readFile(organisationId, version.fillableKey);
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
    return { mongo, sending, organisation, organisationId };
  }
}
