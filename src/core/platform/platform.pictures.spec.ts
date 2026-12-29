import { beforeAll, describe, expect, test } from "bun:test";
import { pictureVersionOf } from "@softistx/alxia-clavix/picture";
import { authApp, ownerWithOrganisation, signedUp } from "~/auth";
import { operatorAccount, operatorsOf } from "~/operators";
import { accountKey } from "./platform.resolver-support";

// Every account has a picture at Clavix: only the route's rule refuses.
// The handler reads only from the issuer's own address.
const picture = `${accountKey("any").issuer}/p.png`;
const png = new Uint8Array([137, 80, 78, 71]);
const kit = authApp({
  clavixReader: () => ({ user: async () => ({ picture }) }) as never,
  pictureFetch: (async () =>
    new Response(png, { headers: { "content-type": "image/png" } })) as never,
});

type Account = Awaited<ReturnType<typeof signedUp>>;
let owner: Account;
let viewer: Account;
let stranger: Account;
let member: Account;

beforeAll(async () => {
  await operatorsOf(kit).prepare();
  owner = await operatorAccount(kit, "owner");
  viewer = await operatorAccount(kit, "viewer");
  stranger = await signedUp(kit);
  ({ owner: member } = await ownerWithOrganisation(kit));
}, 120_000);

const idOf = async (account: Account) =>
  (await kit.auth.accounts.user.findByEmail(account.email))?.id as string;

const statusOf = async (from: Account | null, of: Account) =>
  (
    await kit.app.fetch(
      new Request(
        `http://api.test/media/accounts/${await idOf(of)}/picture?v=1`,
        from
          ? { headers: { authorization: `Bearer ${from.token}` } }
          : undefined,
      ),
    )
  ).status;

describe("the operators' pictures", () => {
  test("the console lists each operator's account and picture version", async () => {
    const data = await kit.client(viewer.token).call<{
      operators: { accountId: string; pictureVersion: string | null }[];
    }>(`{ operators { accountId pictureVersion } }`);
    const accountId = await idOf(owner);
    expect(data.operators).toContainEqual({
      accountId,
      pictureVersion: pictureVersionOf(picture),
    });
  });

  test("an operator sees another operator's picture", async () => {
    expect(await statusOf(viewer, owner)).toBe(200);
  });

  test("who is no operator sees none of theirs, and an operator no one else's", async () => {
    expect(await statusOf(stranger, owner)).toBe(404);
    expect(await statusOf(member, owner)).toBe(404);
    expect(await statusOf(null, owner)).toBe(404);
    expect(await statusOf(owner, stranger)).toBe(404);
    expect(await statusOf(owner, member)).toBe(404);
  });

  test("a revoked operator neither sees nor is seen", async () => {
    const revoked = await operatorAccount(kit, "viewer");
    expect(await statusOf(revoked, owner)).toBe(200);
    const operators = operatorsOf(kit);
    const accountId = await idOf(revoked);
    const listed = (await operators.list()).find(
      (operator) => operator.subject === accountId,
    );
    await operators.revoke(accountKey(await idOf(owner)), listed?.id as string);
    expect(await statusOf(revoked, owner)).toBe(404);
    expect(await statusOf(owner, revoked)).toBe(404);
  });
});
