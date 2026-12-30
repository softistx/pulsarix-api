import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { accountId, actors } from "../../core/shared/actors";
import { MAX_MEMBER_RATES, MAX_RATE, ROUNDING_MINUTES } from "./billing.rules";

// Rates are integers in the minor unit of the organisation's currency (cents
// for EUR, units for XAF). They live here, never in the projects, the
// organisation or the entries' public fields: only owners and admins read them.
const rate = z.number().int().min(0).max(MAX_RATE);

// The organisation's billing settings, ONE document (`_id` "main"); its
// currency is the organisation's, in the core database.
export const billingSettings = defineCollection({
  name: "billingSettings",
  schema: z.object({
    _id: z.literal("main"),
    defaultHourlyRate: rate.nullable().default(null),
  }),
  timestamps: true,
  actors,
});

// A project's billing settings; a project without a document has the defaults.
export const projectBilling = defineCollection({
  name: "projectBilling",
  schema: z.object({
    _id: id(),
    projectId: objectId(),
    billable: z.boolean().default(false),
    hourlyRate: rate.nullable().default(null),
    memberRates: z
      .array(z.object({ accountId, rate }))
      .max(MAX_MEMBER_RATES)
      .default([]),
    roundingMinutes: z.literal(ROUNDING_MINUTES).default(0),
  }),
  timestamps: true,
  actors,
  indexes: [
    {
      key: { projectId: 1 },
      name: "projectBilling_projectId",
      unique: true,
    },
  ],
});
export type ProjectBillingDocument = ReadDocumentOf<typeof projectBilling>;
