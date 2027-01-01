import { InvalidCursorError } from "@softistx/mongo";
import type { ObjectId } from "mongodb";
import { invalid } from "../../../core/shared/errors";
import { idOrInvalid } from "../../../core/shared/ids";
import { isShipped } from "../../../i18n/shipped";
import type { MailDispatch } from "../documents.dispatch";
import { sendingClosed } from "../documents.errors";
import type { DocumentsMongo } from "../documents.mongo";
import { drawable } from "../documents.pdf";
import { sendableTemplate, storedSending } from "../documents.reads";
import { moveSending } from "../documents.records";
import { type SendingState, sendingState } from "../models";
import {
  again,
  endOf,
  isOpen,
  LIVE,
  type SignerInput,
  sendingsMatch,
  shapedMessage,
  shapedSigner,
  signerIssues,
  stateAt,
} from "../rules";

export interface SendingQuery {
  filter?:
    | {
        state?: SendingState | null | undefined;
        templateId?: string | null | undefined;
        search?: string | null | undefined;
      }
    | null
    | undefined;
  first: number;
  after?: string | null | undefined;
}

export interface NewSending {
  templateId: string;
  signers: readonly SignerInput[];
  message?: string | null | undefined;
}

export interface SendingCountsQuery {
  templateId?: string | null | undefined;
  search?: string | null | undefined;
}

export interface SendingsDeps {
  organisationId: string;
  dispatch: MailDispatch;
  clock: () => Date;
}

// The documents one organisation sent to people outside it to sign.
export class SendingsService {
  constructor(
    private readonly mongo: DocumentsMongo,
    private readonly deps: SendingsDeps,
  ) {}

  get(id: string) {
    return storedSending(this.mongo, id);
  }

  async list({ filter, first, after }: SendingQuery) {
    const match = sendingsMatch(
      {
        state: filter?.state,
        templateId: filter?.templateId
          ? idOrInvalid(filter.templateId, "filter.templateId")
          : null,
        search: filter?.search,
      },
      this.deps.clock(),
    );
    try {
      const page = await this.mongo.db.documentSendings.paginateByCursor({
        filter: match as never,
        orderBy: "createdAt",
        direction: "desc",
        limit: first,
        after: after ?? null,
        scope: JSON.stringify(filter ?? {}),
      });
      return {
        nodes: page.items,
        endCursor: page.nextCursor,
        hasNextPage: page.nextCursor !== null,
      };
    } catch (error) {
      if (error instanceof InvalidCursorError) {
        throw invalid([{ path: "after", code: "validation.errors.invalid" }]);
      }
      throw error;
    }
  }

  // How many sendings the list holds in each state.
  async counts({ templateId, search }: SendingCountsQuery) {
    const now = this.deps.clock();
    const scope = {
      templateId: templateId ? idOrInvalid(templateId, "templateId") : null,
      search,
    };
    const counted = await Promise.all(
      sendingState.options.map(async (state) => {
        const match = sendingsMatch({ ...scope, state }, now);
        const total = await this.mongo.db.documentSendings.count(
          match as never,
        );
        return [state, total] as const;
      }),
    );
    return Object.fromEntries(counted) as Record<SendingState, number>;
  }

  // `language` is the one a signer who names none is written to in.
  async create(input: NewSending, by: string, language: string) {
    const issues = signerIssues(input.signers);
    if (issues.length > 0) throw invalid(issues);
    const signers = input.signers.map((signer) =>
      shapedSigner(signer, signer.language ?? language),
    );
    if (signers.some((signer) => !isShipped(signer.language))) {
      throw invalid([
        { path: "signers.0.language", code: "validation.errors.invalid" },
      ]);
    }
    // The evidence page prints the name: one it cannot draw is refused now.
    const draws = await drawable();
    if (signers.some((signer) => !draws(signer.name))) {
      throw invalid([
        {
          path: "signers.0.name",
          code: "documents.errors.unsupported-characters",
        },
      ]);
    }
    const { template, version } = await sendableTemplate(
      this.mongo,
      input.templateId,
    );
    const now = this.deps.clock();
    const sending = await this.mongo.transaction(async (tx) => {
      const created = await tx.db.documentSendings.create({
        templateId: template._id,
        versionId: version._id,
        versionNumber: version.number,
        documentName: template.name,
        signers,
        message: shapedMessage(input.message),
        state: "sent",
        mailNo: 1,
        pendingMail: { no: 1, kind: "invitation" },
        sentAt: now,
        expiresAt: endOf(now),
      });
      await tx.db.documentEvents.create({
        sendingId: created._id,
        kind: "created",
        at: now,
        by,
      });
      return created;
    });
    await this.mail(sending._id, 1);
    return sending;
  }

  // Asks for the e-mail again. One already waiting is not doubled.
  async remind(id: string, by: string) {
    const found = await this.get(id);
    const now = this.deps.clock();
    if (!isOpen(found, now)) throw sendingClosed();
    if (found.pendingMail) return found;
    const no = found.mailNo + 1;
    const moved = await moveSending(
      this.mongo,
      found._id,
      {
        state: { $in: LIVE },
        expiresAt: { $gt: now },
        mailNo: found.mailNo,
        pendingMail: null,
      },
      {
        mailNo: no,
        pendingMail: { no, kind: "reminder" },
        remindedAt: now,
      },
      { kind: "reminded", at: now, by },
    );
    if (moved) await this.mail(found._id, no);
    return this.get(id);
  }

  // Ends every link. Cancelling twice changes nothing.
  async cancel(id: string, by: string) {
    const found = await this.get(id);
    const now = this.deps.clock();
    if (found.state === "cancelled") return found;
    if (!isOpen(found, now)) throw sendingClosed();
    const moved = await moveSending(
      this.mongo,
      found._id,
      { state: { $in: LIVE }, expiresAt: { $gt: now } },
      {
        state: "cancelled",
        cancelledAt: now,
        pendingMail: null,
        linkHashes: [],
      },
      { kind: "cancelled", at: now, by },
    );
    const after = await this.get(id);
    if (!moved && after.state !== "cancelled") throw sendingClosed();
    return after;
  }

  // A new period and a new link: every earlier one stops working.
  async resend(id: string, by: string) {
    const found = await this.get(id);
    const now = this.deps.clock();
    if (!["sent", "opened", "expired"].includes(stateAt(found, now))) {
      throw sendingClosed();
    }
    const no = found.mailNo + 1;
    const moved = await moveSending(
      this.mongo,
      found._id,
      { state: found.state, mailNo: found.mailNo },
      again(no, now),
      { kind: "resent", at: now, by },
    );
    if (!moved) throw sendingClosed();
    await this.mail(found._id, no);
    return this.get(id);
  }

  private mail(id: ObjectId, mail: number) {
    return this.deps.dispatch({
      organisationId: this.deps.organisationId,
      sendingId: id.toHexString(),
      mail,
    });
  }
}
