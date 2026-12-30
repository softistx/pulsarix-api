import type { PlatformLog } from "@softistx/alxia-operators";
import { tryObjectId } from "@softistx/mongo";
import type { CoreMongo } from "../../config/db";
import { fail } from "../shared/errors";
import { wordsFilter } from "../shared/search-words";

export interface PlatformOrganisationsDeps {
  core: CoreMongo;
  log: PlatformLog;
  // The members of an organisation (removed ones excluded).
  countMembers: (organisationId: string) => Promise<number>;
  // What a restore starts again (work that skipped the suspended organisation).
  restored: (organisationId: string) => Promise<void>;
  clock: () => Date;
}

type OrganisationStatus = "provisioning" | "active" | "archived";

export interface PlatformOrganisationsQuery {
  status?: OrganisationStatus | null | undefined;
  statuses?: readonly OrganisationStatus[] | null | undefined;
  suspended?: boolean | null | undefined;
  search?: string | null | undefined;
  first: number;
  after?: string | null | undefined;
}

type Suspension =
  | { suspendedAt: Date; suspensionReason: string | null }
  | { suspendedAt: null; suspensionReason: null };

const unknown = () =>
  fail("tenancy.errors.unknown-organization", { status: 404 });

// The organisations as the console sees them: their registry entry and a
// member count, never their content or their members.
export class PlatformOrganisationsService {
  constructor(private readonly deps: PlatformOrganisationsDeps) {}

  async list({
    status,
    statuses,
    suspended,
    search,
    first,
    after,
  }: PlatformOrganisationsQuery) {
    // Sorted and deduplicated, so the same choice keeps the same cursor.
    const chosen = statuses?.length
      ? [...new Set(statuses)].sort()
      : status
        ? [status]
        : [];
    const filter = {
      ...(chosen.length > 0 && { status: { $in: chosen } }),
      ...(suspended === true && { suspendedAt: { $ne: null } }),
      ...(suspended === false && { suspendedAt: null }),
      ...(search && wordsFilter(search, ["name", "slug"])),
    };
    const collection = this.deps.core.db.organisations;
    const [page, totalCount] = await Promise.all([
      collection.paginateByCursor({
        filter: filter as never,
        limit: first,
        after: after ?? null,
        orderBy: "createdAt",
        direction: "desc",
        // A cursor belongs to the filter it was made under.
        scope: `platform-organisations:${JSON.stringify(filter, (_, value) =>
          value instanceof RegExp ? value.source : value,
        )}`,
      }),
      collection.count(filter as never),
    ]);
    return { ...page, totalCount };
  }

  async find(id: string) {
    const _id = tryObjectId(id);
    return _id ? await this.deps.core.db.organisations.findById(_id) : null;
  }

  async get(id: string) {
    const organisation = await this.find(id);
    if (!organisation) throw unknown();
    return organisation;
  }

  memberCount(organisationId: string) {
    return this.deps.countMembers(organisationId);
  }

  async suspend(actor: string, id: string, reason?: string | null) {
    await this.get(id);
    await this.mark(actor, id, {
      suspendedAt: this.deps.clock(),
      suspensionReason: reason?.trim() || null,
    });
    return this.get(id);
  }

  async restore(actor: string, id: string) {
    await this.get(id);
    const changed = await this.mark(actor, id, {
      suspendedAt: null,
      suspensionReason: null,
    });
    if (changed) await this.deps.restored(id);
    return this.get(id);
  }

  // The change and its log entry in one transaction; a repeat changes and logs
  // nothing.
  private async mark(actor: string, id: string, change: Suspension) {
    const { core, log, clock } = this.deps;
    const { suspendedAt } = change;
    await log.prepare();
    return core.transaction(async (tx) => {
      const { matchedCount } = await tx.db.organisations.raw.updateOne(
        {
          _id: tryObjectId(id) as never,
          suspendedAt: suspendedAt ? null : { $ne: null },
        },
        { $set: { ...change, updatedAt: clock() } },
        { ...(tx.session && { session: tx.session }) },
      );
      if (matchedCount === 0) return false;
      await log.record(
        {
          actor,
          action: suspendedAt ? "tenant.suspend" : "tenant.restore",
          target: { type: "tenant", id },
          tenantId: id,
        },
        { ...(tx.session && { session: tx.session }) },
      );
      return true;
    });
  }
}
