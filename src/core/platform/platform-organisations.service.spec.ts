import { beforeAll, describe, expect, test } from "bun:test";
import {
  authApp,
  memberWith,
  ownerWithOrganisation,
  type signedUp,
} from "~/auth";
import { codeOf } from "~/http";
import { operatorAccount, operatorsOf, Restore, Suspend } from "~/operators";

const kit = authApp();
// Only this file's organisations match it.
const mark = `zq${Date.now().toString(36)}`;

const List = `query($filter: PlatformOrganisationFilter, $first: Int! = 50, $after: String) {
  platformOrganisations(filter: $filter, first: $first, after: $after) {
    totalCount
    pageInfo { hasNextPage endCursor }
    nodes { id name slug status suspendedAt memberCount createdAt }
  }
}`;
const One = `query($id: ID!) { platformOrganisation(id: $id) { id memberCount } }`;
const Log = `query($tenantId: String) {
  platformLog(tenantId: $tenantId) {
    items { action organisation { id } operator { email } }
  }
}`;

interface Page {
  platformOrganisations: {
    totalCount: number;
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: { id: string; memberCount: number; suspendedAt: string | null }[];
  };
}

let operator: Awaited<ReturnType<typeof signedUp>>;
let cafe: Awaited<ReturnType<typeof ownerWithOrganisation>>;
let other: Awaited<ReturnType<typeof ownerWithOrganisation>>;

beforeAll(async () => {
  await operatorsOf(kit).prepare();
  operator = await operatorAccount(kit, "admin");
  cafe = await ownerWithOrganisation(kit, `Café Étoilé ${mark}`);
  other = await ownerWithOrganisation(kit, `Boulangerie ${mark}`);
}, 120_000);

const list = async (filter: Record<string, unknown>, rest = {}) =>
  (await kit.client(operator.token).call<Page>(List, { filter, ...rest }))
    .platformOrganisations;

const idsOf = async (filter: Record<string, unknown>) =>
  (await list(filter)).nodes.map((n) => n.id);

describe("the console's organisations", () => {
  test("search matches each word anywhere, without case or accents", async () => {
    for (const search of [`cafe etoile ${mark}`, `TOILE ${mark.slice(1)} af`]) {
      expect(await idsOf({ search })).toEqual([cafe.organisation.id]);
    }
    expect(await idsOf({ search: `${mark} absent` })).toEqual([]);
  });

  test("are paged newest first, with a total", async () => {
    const first = await list({ search: mark }, { first: 1 });
    expect(first.totalCount).toBe(2);
    expect(first.pageInfo.hasNextPage).toBe(true);
    expect(first.nodes[0]?.id).toBe(other.organisation.id);
    const second = await list(
      { search: mark },
      { first: 1, after: first.pageInfo.endCursor },
    );
    expect(second.nodes[0]?.id).toBe(cafe.organisation.id);
    expect(second.pageInfo.hasNextPage).toBe(false);
  });

  test("count the members still there", async () => {
    const { owner, organisation } = cafe;
    const member = await memberWith(
      kit,
      organisation.id,
      owner.token,
      "member",
    );
    const count = async () =>
      (
        await kit
          .client(operator.token)
          .call<{ platformOrganisation: { memberCount: number } }>(One, {
            id: organisation.id,
          })
      ).platformOrganisation.memberCount;
    expect(await count()).toBe(2);
    await kit
      .client(owner.token, { organisation: organisation.id })
      .call(`mutation($id: ID!) { removeMember(id: $id) }`, { id: member.id });
    expect(await count()).toBe(1);
  });

  test("an unknown organisation is refused", async () => {
    for (const id of ["0123456789abcdef01234567", "nope"]) {
      const found = await kit.client(operator.token).attempt(One, { id });
      expect(codeOf(found)).toBe("tenancy.errors.unknown-organization");
    }
  });

  test("suspension shows, filters and is logged once", async () => {
    const id = other.organisation.id;
    const client = kit.client(operator.token);
    await client.call(Suspend, { id });
    await client.call(Suspend, { id });
    expect(await idsOf({ search: mark, suspended: true })).toEqual([id]);
    expect(await idsOf({ search: mark, suspended: false })).toEqual([
      cafe.organisation.id,
    ]);
    expect(await idsOf({ search: mark, status: "archived" })).toEqual([]);
    const seen = await kit
      .client(other.owner.token, { organisation: id })
      .call<{ organisation: { suspendedAt: string | null } }>(
        `{ organisation { suspendedAt } }`,
      );
    expect(seen.organisation.suspendedAt).not.toBeNull();

    const restored = await client.call<{
      restoreOrganisation: { suspendedAt: string | null };
    }>(Restore, { id });
    expect(restored.restoreOrganisation.suspendedAt).toBeNull();
    await client.call(Restore, { id });
    const log = await client.call<{
      platformLog: { items: { action: string }[] };
    }>(Log, { tenantId: id });
    expect(log.platformLog.items.map((i) => i.action).sort()).toEqual([
      "tenant.restore",
      "tenant.suspend",
    ]);
  });

  test("several statuses filter at once, and win over the single one", async () => {
    const both = [cafe.organisation.id, other.organisation.id].sort();
    const found = await idsOf({
      search: mark,
      status: "archived",
      statuses: ["active", "archived"],
    });
    expect(found.sort()).toEqual(both);
    expect(await idsOf({ search: mark, statuses: ["archived"] })).toEqual([]);
    expect((await idsOf({ search: mark, statuses: [] })).sort()).toEqual(both);
  });

  test("a reason is read by the members until the restore", async () => {
    const id = cafe.organisation.id;
    const client = kit.client(operator.token);
    const read = async () =>
      (
        await kit
          .client(cafe.owner.token, { organisation: id })
          .call<{ organisation: { suspensionReason: string | null } }>(
            `{ organisation { suspensionReason } }`,
          )
      ).organisation.suspensionReason;
    const suspend = (reason: string) =>
      client.call<{
        suspendOrganisation: { suspensionReason: string | null };
      }>(Suspend, { id, reason });
    const first = await suspend("  Unpaid invoice  ");
    expect(first.suspendOrganisation.suspensionReason).toBe("Unpaid invoice");
    await suspend("Another");
    expect(await read()).toBe("Unpaid invoice");
    await client.call(Restore, { id });
    expect(await read()).toBeNull();
    const blank = await suspend("   ");
    expect(blank.suspendOrganisation.suspensionReason).toBeNull();
    await client.call(Restore, { id });
    const long = await client.attempt(Suspend, { id, reason: "x".repeat(501) });
    expect(codeOf(long)).toBe("validation.errors.invalid-input");
  });

  test("an operator's `actor` lists what they did", async () => {
    const client = kit.client(operator.token);
    const { operators } = await client.call<{
      operators: { actor: string; isSelf: boolean }[];
    }>(`{ operators { actor isSelf } }`);
    const actor = operators.find((entry) => entry.isSelf)?.actor;
    const { platformLog } = await client.call<{
      platformLog: { items: { actor: string }[] };
    }>(
      `query($actor: String) { platformLog(actor: $actor) { items { actor } } }`,
      {
        actor,
      },
    );
    expect(platformLog.items.length).toBeGreaterThan(0);
    expect(platformLog.items.every((entry) => entry.actor === actor)).toBe(
      true,
    );
  });
});
