import { InvalidCursorError } from "@softistx/mongo";
import type { ObjectId } from "mongodb";
import { exhausted, invalid } from "../../../core/shared/errors";
import { idOrInvalid } from "../../../core/shared/ids";
import { retryWriteConflicts } from "../../../core/shared/locked";
import {
  billingAlreadyReleased,
  billingChanged,
  billingNotFound,
  nothingToBill,
  unpricedTime,
} from "../billing.errors";
import type { BillingDocument, BillingState } from "../billing.model";
import { billableTime } from "../billing.registry";
import { type CustomerInput, customerKey, customerOf } from "../rules";
import { billingValues } from "../utils";
import type {
  PreparationInput,
  PreparationService,
} from "./preparation.service";
import type { BillingMongo } from "./settings.service";

export const MAX_BILLING_PAGE = 100;

export interface BillingPageArgs {
  filter?:
    | {
        state?: BillingState | null | undefined;
        customer?: CustomerInput | null | undefined;
      }
    | null
    | undefined;
  first?: number | null | undefined;
  after?: string | null | undefined;
}

// What was billed: marking it, releasing it, reading it.
export class BillingsService {
  constructor(
    private readonly mongo: BillingMongo,
    private readonly preparation: PreparationService,
    private readonly viewerId: string,
  ) {}

  // Writes the billing and locks its entries in one transaction: what is
  // prepared inside it must be what was confirmed. A concurrent writer of the
  // same entries conflicts, and the retry then sees what it wrote.
  async markAsInvoiced(
    input: PreparationInput,
    fingerprint: string,
  ): Promise<BillingDocument> {
    return this.write(async (tx) => {
      const found = await this.preparation.prepare(input, tx);
      if (found.fingerprint !== fingerprint) throw billingChanged();
      if (found.unpriced.length > 0) throw unpricedTime();
      if (found.lines.length === 0) throw nothingToBill();
      const billing = await tx.db.billings.create(
        billingValues(found, this.viewerId, new Date()),
      );
      const locked = await billableTime().lock(
        tx,
        found.entryIds,
        billing._id as ObjectId,
      );
      if (locked !== found.entryIds.length) throw billingChanged();
      return billing;
    });
  }

  // Frees the entries; the billing stays, as history.
  async release(id: string): Promise<BillingDocument> {
    const billingId = idOrInvalid(id);
    return this.write(async (tx) => {
      const found = await tx.db.billings.findById(billingId);
      if (!found) throw billingNotFound();
      if (found.state === "released") throw billingAlreadyReleased();
      const released = await tx.db.billings.update(billingId, {
        state: "released",
        releasedBy: this.viewerId,
        releasedAt: new Date(),
      });
      if (!released) throw billingNotFound();
      await billableTime().release(tx, billingId);
      return released;
    });
  }

  async billing(id: string): Promise<BillingDocument> {
    const found = await this.mongo.db.billings.findById(idOrInvalid(id));
    if (!found) throw billingNotFound();
    return found;
  }

  // The newest first.
  async page({ filter, first, after }: BillingPageArgs) {
    const limit = first ?? 50;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_BILLING_PAGE) {
      throw invalid([
        { path: "first", code: "validation.errors.out-of-range" },
      ]);
    }
    const { state, customer } = filter ?? {};
    const match = {
      ...(state && { state }),
      ...(customer && { customerKey: customerKey(customerOf(customer)) }),
    };
    try {
      const page = await this.mongo.db.billings.paginateByCursor({
        filter: match,
        orderBy: "invoicedAt",
        direction: "desc",
        limit,
        after: after ?? null,
        scope: JSON.stringify(match),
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

  private write<T>(work: (tx: BillingMongo) => Promise<T>): Promise<T> {
    return retryWriteConflicts(
      () => this.mongo.transaction((tx) => work(tx as BillingMongo)),
      exhausted,
    );
  }
}
