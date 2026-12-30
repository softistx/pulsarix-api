import { isMediaKey } from "@softistx/alxia-media";
import { slugTaken } from "@softistx/alxia-tenancy";
import { isObjectIdString, toObjectId } from "@softistx/mongo";
import type {
  CreateOrganisationInput,
  UpdateOrganisationInput,
} from "@/generated/graphql/resolvers";
import type { AppTenancy, CoreMongo, OrganisationMongo } from "../../config/db";
import type { JanusMembership, Viewer } from "../auth";
import { type FieldIssue, fail, invalid } from "../shared/errors";
import { consumeOrRefuse } from "../shared/throttle";
import { tenancyFailure } from "../tenancy";
import {
  billingNeedsCurrency,
  billingNeedsTimeTracking,
  currencyIsLocked,
  logoAndIcon,
  logoNotFound,
  tooManyOrganisations,
} from "./organisations.errors";
import {
  MAX_OWNED_ORGANISATIONS,
  type OrganisationLimits,
} from "./organisations.limits";
import {
  type OrganisationDocument,
  organisationSlug,
  timeZone,
} from "./organisations.model";
import { provisionOrganisation } from "./organisations.provision";
import { currencyLocked } from "./organisations.registry";
import {
  billingRefusal,
  type OrganisationChanges,
  organisationChanges,
  replacedLogo,
} from "./organisations.rules";
import type { LogoStore } from "./organisations.store";
import { byName, slugOf } from "./organisations.utils";

// The organisation registry, in the core database, and the creation of an
// organisation with its database.
export class OrganisationsService {
  constructor(
    private readonly core: CoreMongo,
    private readonly tenancy: Pick<AppTenancy, "provision">,
    private readonly membership: Pick<
      JanusMembership,
      "organizationsOf" | "assign"
    >,
    private readonly logos: LogoStore,
    // The rate limits (none without Redis, in development and specs).
    private readonly limits?: OrganisationLimits,
  ) {}

  // The ACTIVE organisations the account is a member of, by name, each with
  // the account's role there. One whose id no longer names a live registry
  // entry, or that is `provisioning` or `archived`, is left out.
  async mine(accountId: string) {
    const held = (await this.membership.organizationsOf(accountId)).filter(
      ({ organizationId }) => isObjectIdString(organizationId),
    );
    if (held.length === 0) return [];
    const found = await this.core.db.organisations.findMany({
      filter: {
        _id: {
          $in: held.map(({ organizationId }) => toObjectId(organizationId)),
        },
        status: "active",
      },
    });
    const roles = new Map(
      held.map(({ organizationId, role }) => [organizationId, role]),
    );
    return found.sort(byName).flatMap((organisation) => {
      const role = roles.get(organisation._id.toHexString());
      return role ? [{ organisation, role }] : [];
    });
  }

  // An account creates at most 5 organisations an hour (rate limit, 429
  // `auth.errors.too-many-attempts`) and owns at most 10 (409
  // `organisations.errors.too-many`).
  private async guardCreation(accountId: string) {
    const owned = (await this.mine(accountId)).filter(
      ({ role }) => role === "owner",
    );
    if (owned.length >= MAX_OWNED_ORGANISATIONS) {
      throw tooManyOrganisations(MAX_OWNED_ORGANISATIONS);
    }
    if (!this.limits) return;
    // Fail closed, like the intake: a limit that cannot be checked is a 503,
    // never a free creation (each one provisions a database).
    await consumeOrRefuse(
      this.limits.organisationCreate,
      { accountId },
      "organisation creation",
    );
  }

  // Registers the organisation, creates and migrates its database, activates
  // it, and makes the account its owner. A taken slug is 409
  // `tenancy.errors.slug-taken`.
  async create(accountId: string, input: CreateOrganisationInput) {
    const name = input.name.trim();
    const slug = input.slug?.trim() || slugOf(name);
    const zone = input.timeZone?.trim() || "UTC";
    const issues: FieldIssue[] = [];
    if (!name)
      issues.push({ path: "name", code: "validation.errors.required" });
    if (!organisationSlug.safeParse(slug).success) {
      issues.push({ path: "slug", code: "validation.errors.invalid" });
    }
    if (!timeZone.safeParse(zone).success) {
      issues.push({ path: "timeZone", code: "validation.errors.invalid" });
    }
    if (issues.length > 0) throw invalid(issues);
    // A taken slug is refused before the attempt is counted: a 409 never burns
    // one of the 5 hourly creations. (Two creations racing for one slug still
    // reach `provision`, whose unique index has the last word.)
    if (await this.core.db.organisations.findFirst({ slug })) {
      throw tenancyFailure(slugTaken(slug));
    }
    await this.guardCreation(accountId);
    const tenant = await provisionOrganisation(
      this.tenancy,
      { slug, name },
      accountId,
    );
    // The organisation is active as soon as it is provisioned, so a failure
    // after this point (the owner's grant, the time zone) archives it: an active
    // organisation nobody owns is unreachable.
    try {
      await this.membership.assign(
        tenant._id.toHexString(),
        accountId,
        "owner",
      );
      const organisation: OrganisationDocument =
        zone === tenant.timeZone
          ? tenant
          : await this.core.as(accountId).db.organisations.update(tenant._id, {
              timeZone: zone,
              version: tenant.version,
            });
      return { organisation, role: "owner" as const };
    } catch (error) {
      await this.core
        .as(accountId)
        .db.organisations.update(tenant._id, {
          status: "archived",
          version: tenant.version,
        })
        .catch(() => undefined);
      throw error;
    }
  }

  // Changes the name, the time zone or the organisation's mark. A field left
  // out stays; null removes a mark and is refused for the others, before
  // anything is written. A replaced logo leaves the bucket.
  private async assertBilling(
    organisation: OrganisationDocument,
    changes: OrganisationChanges,
    mongo: OrganisationMongo,
  ) {
    const refusal = billingRefusal(organisation, changes);
    if (refusal === "needs-time-tracking") throw billingNeedsTimeTracking();
    if (refusal === "needs-currency") throw billingNeedsCurrency();
    const { currency } = changes;
    if (!currency || currency === organisation.currency) return;
    if (await currencyLocked(mongo)) throw currencyIsLocked();
  }

  async update(
    actor: string,
    organisation: OrganisationDocument,
    input: UpdateOrganisationInput,
    // The organisation's database, asked whether its currency is locked.
    mongo: OrganisationMongo,
  ): Promise<OrganisationDocument> {
    const { changes, issues, bothMarks } = organisationChanges(input);
    if (issues.length > 0) throw invalid(issues);
    if (bothMarks) throw logoAndIcon();
    if (Object.keys(changes).length === 0) return organisation;
    await this.assertBilling(organisation, changes, mongo);
    const id = organisation._id.toHexString();
    const { logoKey } = changes;
    if (logoKey && logoKey !== organisation.logoKey) {
      // Only a key uploaded into this organisation's folder is taken.
      const held =
        isMediaKey(logoKey) && (await this.logos.exists(id, logoKey));
      if (!held) throw logoNotFound();
    }
    const updated = await this.core
      .as(actor)
      .db.organisations.update(organisation._id, {
        ...changes,
        version: organisation.version,
      });
    const old = replacedLogo(organisation, changes);
    if (old) await this.logos.remove(id, old);
    return updated;
  }

  // Requires (or stops requiring) a second factor of every member. Turning it
  // on needs the actor's own second factor, so the actor is not locked out.
  async setSecondFactorRequired(
    actor: Viewer,
    organisation: OrganisationDocument,
    required: boolean,
  ): Promise<OrganisationDocument> {
    if (required && !actor.hasSecondFactor) {
      throw fail("auth.errors.second-factor-not-enrolled", { status: 409 });
    }
    if (organisation.requireSecondFactor === required) return organisation;
    return this.core.as(actor.id).db.organisations.update(organisation._id, {
      requireSecondFactor: required,
      version: organisation.version,
    });
  }
}
