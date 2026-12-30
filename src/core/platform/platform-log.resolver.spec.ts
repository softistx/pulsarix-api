import { beforeAll, describe, expect, test } from "bun:test";
import { authApp, ownerWithOrganisation, signedUp } from "~/auth";
import { codeOf } from "~/http";
import { operatorAccount, operatorsOf, Restore, Suspend } from "~/operators";

const kit = authApp();

const Log = `query($actor: String, $tenantId: String, $actors: [String!], $actions: [String!], $tenantIds: [String!], $after: String, $limit: Int! = 100) {
  platformLog(actor: $actor, tenantId: $tenantId, actors: $actors, actions: $actions, tenantIds: $tenantIds, after: $after, limit: $limit) {
    items { actor action tenantId }
    nextCursor
    totalCount
  }
}`;

interface Page {
  items: { actor: string; action: string; tenantId: string }[];
  nextCursor: string | null;
  totalCount: number;
}

type Account = Awaited<ReturnType<typeof signedUp>>;
let owner: Account;
let admin: Account;
let viewer: Account;
let first: string;
let second: string;

const read = async (variables: Record<string, unknown>, account = owner) =>
  (await kit.client(account.token).call<{ platformLog: Page }>(Log, variables))
    .platformLog;

beforeAll(async () => {
  await operatorsOf(kit).prepare();
  owner = await operatorAccount(kit, "owner");
  admin = await operatorAccount(kit, "admin");
  viewer = await operatorAccount(kit, "viewer");
  first = (await ownerWithOrganisation(kit)).organisation.id;
  second = (await ownerWithOrganisation(kit)).organisation.id;
  // Two entries by the admin on the first, one by the owner on the second.
  await kit.client(admin.token).call(Suspend, { id: first });
  await kit.client(admin.token).call(Restore, { id: first });
  await kit.client(owner.token).call(Suspend, { id: second });
}, 120_000);

const both = () => [first, second];

describe("platformLog's filters and count", () => {
  test("several organisations, actions and actors", async () => {
    const all = await read({ tenantIds: both() });
    expect(all.totalCount).toBe(3);
    expect(all.items).toHaveLength(3);

    const [suspension, restore, mine] = [...all.items].reverse();
    const suspended = await read({
      tenantIds: both(),
      actions: [suspension?.action],
    });
    expect(suspended.totalCount).toBe(2);
    const either = await read({
      tenantIds: both(),
      actions: [suspension?.action, restore?.action],
    });
    expect(either.totalCount).toBe(3);

    const adminOnly = await read({
      tenantIds: both(),
      actors: [restore?.actor],
    });
    expect(adminOnly.totalCount).toBe(2);
    const operators = await read({
      tenantIds: both(),
      actors: [restore?.actor, mine?.actor],
    });
    expect(operators.totalCount).toBe(3);
  });

  test("the count is the same on every page", async () => {
    const one = await read({ tenantIds: both(), limit: 2 });
    expect(one.items).toHaveLength(2);
    expect(one.totalCount).toBe(3);
    const two = await read({
      tenantIds: both(),
      limit: 2,
      after: one.nextCursor,
    });
    expect(two.items).toHaveLength(1);
    expect(two.totalCount).toBe(3);
    expect(two.nextCursor).toBeNull();
  });

  test("the list wins over the single value, and an empty one filters nothing", async () => {
    const listed = await read({ tenantId: second, tenantIds: [first] });
    expect(listed.totalCount).toBe(2);
    expect(listed.items.every((e) => e.tenantId === first)).toBe(true);
    const unfiltered = await read({ tenantId: second, tenantIds: [] });
    expect(unfiltered.totalCount).toBeGreaterThanOrEqual(3);
    const single = await read({ tenantId: second });
    expect(single.totalCount).toBe(1);
  });

  test("more than 100 values are invalid input", async () => {
    const actors = Array.from({ length: 101 }, (_, i) => `actor-${i}`);
    const refused = await kit.client(owner.token).attempt(Log, { actors });
    expect(codeOf(refused)).toBe("validation.errors.invalid-input");
  });

  test("a viewer reads the count, who is no operator does not", async () => {
    expect((await read({ tenantIds: both() }, viewer)).totalCount).toBe(3);
    const stranger = await signedUp(kit);
    const refused = await kit
      .client(stranger.token)
      .attempt(Log, { tenantIds: both() });
    expect(codeOf(refused)).toBe("platform.errors.not-found");
  });
});
