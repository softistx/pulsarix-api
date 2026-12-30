import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { accountId, actors } from "../../core/shared/actors";
import {
  MAX_BILLING_ENTRIES,
  MAX_BILLING_LINES,
  MAX_MEMBER_RATES,
  MAX_RATE,
  ROUNDING_MINUTES,
} from "./rules";

// Rates are integers in the minor unit of the organisation's currency (cents
// for EUR, units for XAF). They live here, never in the projects, the
// organisation or the entries' public fields: only owners and admins read them.
const rate = z.number().int().min(0).max(MAX_RATE);

const customer = z.object({ id: z.string().nullable(), name: z.string() });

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
    customer: customer.nullable().default(null),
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

// What a billing is: today a statement, marked invoiced by hand, then perhaps
// released. New modes and states (a draft in the invoicing app) add values.
export const BILLING_MODES = ["statement"] as const;
export const BILLING_STATES = ["invoiced", "released"] as const;
export type BillingState = (typeof BILLING_STATES)[number];

const seconds = z.number().int().min(0);
const amount = z.number().int().min(0);

// A line as it was billed: the ticket's key and title of that day.
const billingLine = z.object({
  issueId: objectId(),
  issueKey: z.string(),
  title: z.string(),
  projectId: objectId(),
  projectKey: z.string(),
  projectName: z.string(),
  seconds,
  billedSeconds: seconds,
  rate,
  amount,
});

// The history of what was billed. A release changes its state and frees its
// entries; nothing else is ever rewritten.
export const billings = defineCollection({
  name: "billings",
  schema: z.object({
    _id: id(),
    mode: z.enum(BILLING_MODES),
    state: z.enum(BILLING_STATES),
    customer,
    customerKey: z.string(),
    from: z.iso.date(),
    to: z.iso.date(),
    currency: z.string(),
    lines: z.array(billingLine).max(MAX_BILLING_LINES),
    seconds,
    billedSeconds: seconds,
    amount,
    entryIds: z.array(objectId()).max(MAX_BILLING_ENTRIES),
    invoicedBy: accountId,
    invoicedAt: z.date(),
    releasedBy: accountId.nullable().default(null),
    releasedAt: z.date().nullable().default(null),
  }),
  timestamps: true,
  actors,
  indexes: [
    { key: { invoicedAt: -1, _id: -1 }, name: "billings_invoicedAt" },
    {
      key: { state: 1, invoicedAt: -1, _id: -1 },
      name: "billings_stateInvoicedAt",
    },
    {
      key: { customerKey: 1, invoicedAt: -1, _id: -1 },
      name: "billings_customerInvoicedAt",
    },
  ],
});
export type BillingDocument = ReadDocumentOf<typeof billings>;
