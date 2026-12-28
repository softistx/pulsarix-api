import { beforeAll, describe, expect, test } from "bun:test";
import {
  authApp,
  ownerWithOrganisation,
  proveEmail,
  signedUp,
  tokenSent,
  uniqueEmail,
} from "~/auth";
import { codeOf } from "~/http";
import { operatorAccount, operatorsOf, Restore, Suspend } from "~/operators";

const kit = authApp();

const Role = `{ operatorRole }`;
const Operators = `{ operators { id email role isSelf } }`;
const Pending = `{ operatorInvitations { id email role status } }`;
const Log = `query($action: String, $after: String) {
  platformLog(action: $action, after: $after, limit: 100) {
    items { actor action tenantId target { type id operator { email } } operator { email } organisation { id } }
    nextCursor
  }
}`;
const Organisations = `{ platformOrganisations(first: 1) { totalCount } }`;
const Invite = `mutation($email: String!, $role: OperatorRole!) {
  inviteOperator(email: $email, role: $role) { id email role status }
}`;
const Resend = `mutation($id: ID!) { resendOperatorInvitation(id: $id) { id } }`;
const Withdraw = `mutation($id: ID!) { revokeOperatorInvitation(id: $id) }`;
const Accept = `mutation($token: String!) {
  acceptOperatorInvitation(token: $token) { id role isSelf }
}`;
const ChangeRole = `mutation($id: ID!, $role: OperatorRole!) {
  changeOperatorRole(id: $id, role: $role) { id role }
}`;
const Revoke = `mutation($id: ID!) { revokeOperator(id: $id) }`;

const anId = "0123456789abcdef01234567";
const reads = [
  [Operators, {}],
  [Pending, {}],
  [Log, {}],
  [Organisations, {}],
  [`query($id: ID!) { platformOrganisation(id: $id) { id } }`, { id: anId }],
] as const;
const tenantWrites = [
  [Suspend, { id: anId }],
  [Restore, { id: anId }],
] as const;
const managerWrites = [
  [Invite, { email: "nobody@pulsarix.test", role: "viewer" }],
  [Resend, { id: anId }],
  [Withdraw, { id: anId }],
  [ChangeRole, { id: anId, role: "viewer" }],
  [Revoke, { id: anId }],
] as const;

type Account = Awaited<ReturnType<typeof signedUp>>;
let owner: Account;
let admin: Account;
let viewer: Account;
let stranger: Account;

beforeAll(async () => {
  await operatorsOf(kit).prepare();
  owner = await operatorAccount(kit, "owner");
  admin = await operatorAccount(kit, "admin");
  viewer = await operatorAccount(kit, "viewer");
  stranger = await signedUp(kit);
}, 120_000);

const as = (account: Account) => kit.client(account.token);

async function refused(
  account: Account | null,
  operations: readonly (readonly [string, Record<string, unknown>])[],
  code: string,
) {
  for (const [query, variables] of operations) {
    const client = kit.client(account?.token);
    expect(codeOf(await client.attempt(query, variables))).toBe(code);
  }
}

const all = [...reads, ...tenantWrites, ...managerWrites];

describe("the console's guards", () => {
  test("anonymous is 401, and someone who is no operator 404", async () => {
    await refused(
      null,
      [...all, [Role, {}], [Accept, { token: "x" }]],
      "auth.errors.unauthenticated",
    );
    await refused(stranger, all, "platform.errors.not-found");
    const role = await as(stranger).call<{ operatorRole: null }>(Role);
    expect(role.operatorRole).toBeNull();
  });

  test("a viewer reads, and writes nothing", async () => {
    const role = await as(viewer).call<{ operatorRole: string }>(Role);
    expect(role.operatorRole).toBe("viewer");
    await as(viewer).call(Operators);
    await as(viewer).call(Pending);
    await as(viewer).call(Log);
    await as(viewer).call(Organisations);
    await refused(
      viewer,
      [...tenantWrites, ...managerWrites],
      "platform.errors.forbidden",
    );
  });

  test("an admin suspends and restores, and manages no operator", async () => {
    const { organisation } = await ownerWithOrganisation(kit);
    const variables = { id: organisation.id };
    await as(admin).call(Suspend, variables);
    await as(admin).call(Restore, variables);
    await refused(admin, managerWrites, "platform.errors.forbidden");
  });

  test("being an operator opens nothing inside an organisation", async () => {
    const { organisation } = await ownerWithOrganisation(kit);
    const inside = kit.client(owner.token, { organisation: organisation.id });
    const read = await inside.attempt(`{ organisation { id } }`);
    expect(read.errors?.length).toBeGreaterThan(0);
    const write = await inside.attempt(
      `mutation { createProject(input: { key: "NOPE", name: "No" }) { id } }`,
    );
    expect(write.errors?.length).toBeGreaterThan(0);
  });
});

describe("operators and their invitations", () => {
  test("invite, cooldown, accept, change the role, revoke", async () => {
    const email = uniqueEmail("operator");
    const { inviteOperator } = await as(owner).call<{
      inviteOperator: { id: string; status: string };
    }>(Invite, { email, role: "viewer" });
    expect(inviteOperator.status).toBe("pending");
    await kit.settled();
    const token = tokenSent(kit, email, "operatorInvitation");

    const soon = await as(owner).attempt(Resend, { id: inviteOperator.id });
    expect(codeOf(soon)).toBe("platform.errors.invite-too-soon");

    const invitee = await signedUp(kit, "Invitee", email);
    const unproven = await as(invitee).attempt(Accept, { token });
    expect(codeOf(unproven)).toBe("platform.errors.email-not-verified");
    const mismatch = await as(stranger).attempt(Accept, { token });
    expect(mismatch.errors?.length).toBeGreaterThan(0);
    await proveEmail(kit, email);
    const accepted = await as(invitee).call<{
      acceptOperatorInvitation: { id: string; role: string; isSelf: boolean };
    }>(Accept, { token });
    expect(accepted.acceptOperatorInvitation).toMatchObject({
      role: "viewer",
      isSelf: true,
    });
    const id = accepted.acceptOperatorInvitation.id;

    const listed = await as(owner).call<{
      operators: { email: string; isSelf: boolean }[];
    }>(Operators);
    expect(listed.operators.find((o) => o.email === email)?.isSelf).toBe(false);
    expect(listed.operators.find((o) => o.email === owner.email)?.isSelf).toBe(
      true,
    );

    await as(owner).call(ChangeRole, { id, role: "admin" });
    await as(owner).call(Revoke, { id });
    const gone = await as(invitee).call<{ operatorRole: null }>(Role);
    expect(gone.operatorRole).toBeNull();

    const log = await as(owner).call<{
      platformLog: { items: { target: { id: string } }[] };
    }>(Log);
    expect(log.platformLog.items.length).toBeGreaterThan(0);
  });

  test("a waiting invitation is listed and withdrawn", async () => {
    const email = uniqueEmail("withdrawn");
    const { inviteOperator } = await as(owner).call<{
      inviteOperator: { id: string };
    }>(Invite, { email, role: "admin" });
    const waiting = async () =>
      (
        await as(owner).call<{ operatorInvitations: { id: string }[] }>(Pending)
      ).operatorInvitations.map((i) => i.id);
    expect(await waiting()).toContain(inviteOperator.id);
    await as(owner).call(Withdraw, { id: inviteOperator.id });
    expect(await waiting()).not.toContain(inviteOperator.id);
    await kit.settled();
  });

  test("a bad cursor of the log is invalid input", async () => {
    const bad = await as(owner).attempt(Log, { after: "nonsense" });
    expect(codeOf(bad)).toBe("validation.errors.invalid-input");
  });

  test("the last owner stays", async () => {
    const { operators } = await as(owner).call<{
      operators: { id: string; role: string; isSelf: boolean }[];
    }>(Operators);
    for (const other of operators) {
      if (other.role === "owner" && !other.isSelf)
        await as(owner).call(Revoke, { id: other.id });
    }
    const self = operators.find((o) => o.isSelf)?.id as string;
    const demoted = await as(owner).attempt(ChangeRole, {
      id: self,
      role: "viewer",
    });
    expect(codeOf(demoted)).toBe("platform.errors.last-owner");
    const revoked = await as(owner).attempt(Revoke, { id: self });
    expect(codeOf(revoked)).toBe("platform.errors.last-owner");
  });

  test("managing operators asks for a recent sign-in", async () => {
    kit.clock.advance(11 * 60 * 1000);
    await refused(owner, managerWrites, "auth.errors.step-up-required");
    await as(owner).call(Operators);
  });
});
