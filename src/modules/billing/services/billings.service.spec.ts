import { describe, expect, test } from "bun:test";
import { toObjectId } from "@softistx/mongo";
import {
  Billing,
  type BillingData,
  Billings,
  billable,
  billed,
  Customers,
  january,
  MarkInvoiced,
  Organisation,
  Release,
} from "~/billing";
import { codeOf } from "~/http";
import { Correct, MoveTime, Remove } from "~/time-entries";
import { tenancy } from "../../../config/db";
import { issueChanged } from "../../issues/public";
import type { TimeTrackingMongo } from "../../time-tracking/time-tracking.types";
import { billableTime, registerBillableTime } from "../billing.registry";

const ENTRY_BILLED = "time-tracking.errors.entry-billed";

describe("marking as invoiced", () => {
  test("stores the lines and locks the entries against every write", async () => {
    const base = await billable();
    const { asOwner, asMember, issue, make, logOn } = base;
    const entry = await logOn(issue.id, 1200);
    const found = await base.invoice();
    expect(found).toMatchObject({
      mode: "statement",
      state: "invoiced",
      customer: { id: null, name: "Acme" },
      currency: "EUR",
      seconds: 1200,
      amount: 2000,
      invoicedBy: base.owner.id,
      releasedAt: null,
    });
    expect((await base.billedEntries()).map((one) => one.billed)).toEqual([
      true,
    ]);
    // Its author, with no billing right, reads that it is billed.
    const seen = await asMember.call<{
      timeEntries: { nodes: { billed: boolean }[] };
    }>(`query { timeEntries { nodes { billed } } }`);
    expect(seen.timeEntries.nodes).toEqual([{ billed: true }]);
    const other = await make();
    for (const client of [asMember, asOwner]) {
      expect(
        codeOf(
          await client.attempt(Correct, {
            id: entry.id,
            input: { durationSeconds: 60 },
          }),
        ),
      ).toBe(ENTRY_BILLED);
      expect(codeOf(await client.attempt(Remove, { id: entry.id }))).toBe(
        ENTRY_BILLED,
      );
    }
    const moved = await asOwner.attempt(MoveTime, {
      from: issue.id,
      to: other,
    });
    expect(codeOf(moved)).toBe(ENTRY_BILLED);
    // A ticket that would change project keeps its billed time.
    const mongo = (await tenancy.databaseOf(
      base.organisation.id,
    )) as unknown as TimeTrackingMongo;
    const stored = await mongo.db.issues.findById(toObjectId(issue.id));
    if (!stored) throw new Error("no issue");
    const change = issueChanged(mongo as never, {
      verb: "updated",
      issue: {
        ...stored,
        projectId: toObjectId("0123456789abcdef01234567"),
      },
      actorId: base.owner.id,
      organisationId: base.organisation.id,
      changes: [{ field: "projectId", from: "a", to: "b" }],
    });
    await expect(change).rejects.toMatchObject({
      extensions: { code: ENTRY_BILLED },
    });
    // What is billed is not billed again.
    const again = await base.preview();
    expect(again.lines).toEqual([]);
    const empty = await asOwner.attempt(MarkInvoiced, {
      input: january,
      fingerprint: again.fingerprint,
    });
    expect(codeOf(empty)).toBe("billing.errors.nothing-to-bill");
  });

  test("refuses what changed since the preview, and time with no rate", async () => {
    const { asOwner, projectId, issue, logOn, preview, setProject } =
      await billable({ hourlyRate: null });
    await logOn(issue.id, 600);
    const unpriced = await preview();
    const refused = await asOwner.attempt(MarkInvoiced, {
      input: january,
      fingerprint: unpriced.fingerprint,
    });
    expect(codeOf(refused)).toBe("billing.errors.unpriced");
    await setProject(projectId, { hourlyRate: 100 });
    const stale = await preview();
    await logOn(issue.id, 600);
    const changed = await asOwner.attempt(MarkInvoiced, {
      input: january,
      fingerprint: stale.fingerprint,
    });
    expect(codeOf(changed)).toBe("billing.errors.changed");
  });

  test("makes one billing of two simultaneous calls", async () => {
    const { asOwner, issue, logOn, preview } = await billable();
    await logOn(issue.id, 600);
    const { fingerprint } = await preview();
    const call = () =>
      asOwner.attempt(MarkInvoiced, { input: january, fingerprint });
    const both = await Promise.all([call(), call()]);
    expect(both.map((answer) => codeOf(answer) ?? "done").sort()).toEqual([
      "billing.errors.changed",
      "done",
    ]);
    const { billings } = await asOwner.call<{
      billings: { nodes: unknown[] };
    }>(Billings);
    expect(billings.nodes).toHaveLength(1);
  });

  test("writes nothing when an entry cannot be locked", async () => {
    const base = await billable();
    await base.logOn(base.issue.id, 600);
    await base.logOn(base.issue.id, 900);
    const real = billableTime();
    const undo = registerBillableTime({
      ...real,
      lock: (mongo, ids, billingId) =>
        real.lock(mongo, ids.slice(1), billingId),
    });
    try {
      const { fingerprint } = await base.preview();
      const refused = await base.asOwner.attempt(MarkInvoiced, {
        input: january,
        fingerprint,
      });
      expect(codeOf(refused)).toBe("billing.errors.changed");
    } finally {
      undo();
    }
    const { billings } = await base.asOwner.call<{
      billings: { nodes: unknown[] };
    }>(Billings);
    expect(billings.nodes).toEqual([]);
    expect((await base.billedEntries()).map((one) => one.billed)).toEqual([
      false,
      false,
    ]);
  });
});

describe("releasing", () => {
  test("frees the entries once and keeps the billing", async () => {
    const base = await billable();
    const { asOwner, asAdmin, issue, logOn } = base;
    const entry = await logOn(issue.id, 600);
    const { id } = await base.invoice();
    // Turning billing off keeps the lock and the billing.
    await asOwner.call(Organisation, { input: { billing: false } });
    expect(codeOf(await asOwner.attempt(Release, { id }))).toBe(
      "billing.errors.disabled",
    );
    expect(codeOf(await asOwner.attempt(Remove, { id: entry.id }))).toBe(
      ENTRY_BILLED,
    );
    await asOwner.call(Organisation, { input: { billing: true } });
    const { releaseBilling } = await asAdmin.call<{
      releaseBilling: BillingData;
    }>(Release, { id });
    expect(releaseBilling).toMatchObject({
      state: "released",
      releasedBy: base.admin.id,
      amount: 1000,
    });
    expect(codeOf(await asOwner.attempt(Release, { id }))).toBe(
      "billing.errors.already-released",
    );
    expect((await base.billedEntries()).map((one) => one.billed)).toEqual([
      false,
    ]);
    const kept = await asOwner.call<{
      billing: BillingData & { statement: { content: string } };
    }>(Billing, { id });
    expect(kept.billing.lines).toHaveLength(1);
    expect(kept.billing.statement.content).toContain('"ABC-1"');
    expect((await base.invoice()).id).not.toBe(id);
  });
});

describe("reading billings", () => {
  test("pages the newest first and filters by state and customer", async () => {
    const base = await billable();
    const { asOwner, issue, logOn } = base;
    await logOn(issue.id, 600);
    const first = await base.invoice();
    await logOn(issue.id, 600);
    const second = await base.invoice();
    await asOwner.call(Release, { id: first.id });
    const page = async (variables: Record<string, unknown>) =>
      (
        await asOwner.call<{
          billings: {
            nodes: { id: string }[];
            endCursor: string | null;
            hasNextPage: boolean;
          };
        }>(Billings, variables)
      ).billings;
    const one = await page({ first: 1 });
    expect([one.nodes[0]?.id, one.hasNextPage]).toEqual([second.id, true]);
    const two = await page({ first: 1, after: one.endCursor });
    expect([two.nodes[0]?.id, two.hasNextPage]).toEqual([first.id, false]);
    const released = await page({ filter: { state: "released" } });
    expect(released.nodes.map((node) => node.id)).toEqual([first.id]);
    const acme = await page({ filter: { customer: { name: "ACME" } } });
    expect(acme.nodes).toHaveLength(2);
    const nobody = await page({ filter: { customer: { name: "Other" } } });
    expect(nobody.nodes).toEqual([]);
    for (const variables of [{ first: 101 }, { after: "nope" }]) {
      expect(codeOf(await asOwner.attempt(Billings, variables))).toBe(
        "validation.errors.invalid-input",
      );
    }
    const missing = await asOwner.attempt(Billing, {
      id: "0123456789abcdef01234567",
    });
    expect(codeOf(missing)).toBe("billing.errors.not-found");
  });

  test("is refused to members and viewers, and while billing is off", async () => {
    const base = await billable();
    await base.logOn(base.issue.id, 600);
    const { id } = await base.invoice();
    for (const client of [base.asMember, base.asViewer]) {
      for (const attempt of [
        await client.attempt(Billings),
        await client.attempt(Billing, { id }),
        await client.attempt(Release, { id }),
        await client.attempt(MarkInvoiced, {
          input: january,
          fingerprint: "x",
        }),
      ]) {
        expect(codeOf(attempt)).toBe("auth.errors.forbidden");
        expect(JSON.stringify(attempt.data ?? null)).not.toContain("amount");
      }
    }
    const off = await billed(false);
    for (const attempt of [
      await off.asOwner.attempt(Billings),
      await off.asOwner.attempt(Customers),
    ]) {
      expect(codeOf(attempt)).toBe("billing.errors.disabled");
    }
  });
});
