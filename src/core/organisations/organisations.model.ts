import { localeSchema } from "@softistx/graphql-scalars";
import { defineCollection, id, type ReadDocumentOf } from "@softistx/mongo";
import { z } from "zod";
import type { Role } from "../access";
import { actors } from "../shared/actors";

// `provisioning`: registered, its database not ready yet (or provisioning
// failed half-way: `bun run db:sync` finishes it). `active`: the only status a
// request resolves. `archived`: kept, never resolved.
export const organisationStatus = z.enum([
  "provisioning",
  "active",
  "archived",
]);
export type OrganisationStatus = z.infer<typeof organisationStatus>;

// An organisation's address in URLs: lower case, digits and single hyphens,
// and never 24 hex digits, which is an organisation id (a request names an
// organisation by either, so a slug that looked like an id could shadow one).
// One regex, so the collection's validator carries it as well.
export const organisationSlug = z
  .string()
  .min(2)
  .max(63)
  .regex(/^(?![0-9a-f]{24}$)[a-z0-9]+(?:-[a-z0-9]+)*$/);

// An IANA time zone name ("Europe/Paris"), checked by the runtime's ICU.
export const timeZone = z.string().refine((name) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}, "not an IANA time zone");

// A symbol of the app's icon field, `family/style/name`, as a project's.
export const organisationIcon = z
  .string()
  .max(100)
  .regex(/^[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+$/);

// The organisation registry, in the core database: the tenant itself. Its
// `_id` names its own database (`<prefix><id>`, the `perOrganization` store of
// @softistx/alxia-tenancy, `tenancyOf` in src/config/db.ts); `slug` names it in URLs and
// is retired with it.
export const organisations = defineCollection({
  name: "organisations",
  schema: z.object({
    _id: id(),
    name: z.string().trim().min(1).max(200),
    slug: organisationSlug,
    timeZone: timeZone.default("UTC"),
    status: organisationStatus.default("provisioning"),
    // Every member must have an active TOTP second factor (A1b): one without it
    // reads nothing of the organisation until they enrol.
    requireSecondFactor: z.boolean().default(false),
    // Whether members log time on issues. Absent means off; turning it off
    // keeps the entries.
    timeTracking: z.boolean().optional(),
    // Whether the tracked time is billed (needs `timeTracking` and a currency);
    // absent means off.
    billing: z.boolean().optional(),
    // ISO 4217, the currency of every billing rate of the organisation.
    currency: z.string().length(3).optional(),
    // Set by the operators' console: the organisation is then read-only
    // (core/tenancy/suspension.ts).
    suspendedAt: z.date().nullable().optional(),
    // What the operator gave as the reason, while it is suspended.
    suspensionReason: z.string().max(500).nullable().optional(),
    // Its own mark, one of the two at most: an uploaded image (the key of the
    // `logos` file kind) or a symbol. Neither: the app's mark.
    logoKey: z.string().nullable().optional(),
    iconName: organisationIcon.nullable().optional(),
  }),
  timestamps: true,
  softDelete: true,
  optimisticLock: true,
  actors,
  indexes: [
    { key: { slug: 1 }, unique: true, name: "organisations_slugUnique" },
  ],
});

export type OrganisationDocument = ReadDocumentOf<typeof organisations>;

// What `myOrganisations` reads: an organisation with the viewer's role in it.
export interface MyOrganisationView {
  organisation: OrganisationDocument;
  role: Role;
}

// The organisation's own settings, ONE document (`_id` "main") in the
// organisation's database. An organisation's database cannot be empty
// (`defineMongo` refuses a database with no collection), and this is the first
// thing that belongs to an organisation alone; projects, issues and the rest
// join it with the slices that add them. The document is made on first write.
export const settings = defineCollection({
  name: "settings",
  schema: z.object({
    _id: z.literal("main"),
    // The language of notifications and digests the organisation sends.
    defaultLocale: localeSchema.default("en"),
  }),
  timestamps: true,
  actors,
});
