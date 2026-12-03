import { expect } from "bun:test";
import {
  type AuthApp,
  ownerWithOrganisation,
  signedUp,
  tokenSent,
  uniqueEmail,
} from "~/auth";

export const Invite = `mutation($input: InviteMemberInput!) {
  inviteMember(input: $input) { id email role status }
}`;
export const Accept = `mutation($token: String!) {
  acceptInvitation(token: $token) { linked }
}`;
const ConfirmEmail = `mutation($t: String!) {
  confirmEmailVerification(token: $t) { id }
}`;
export const Members = `{ members { id name email role isViewer } }`;
export const ChangeRole = `mutation($id: ID!, $role: Role!) {
  changeMemberRole(id: $id, role: $role) { id role }
}`;

// An account of `email` whose address is proved (the invitation's acceptance
// needs the signed-in viewer's verified e-mail, which Clavix vouches for).
export async function verifiedAccount(
  kit: AuthApp,
  name: string,
  email: string,
) {
  const account = await signedUp(kit, name, email);
  const asAccount = kit.client(account.token);
  await asAccount.call(`mutation { requestEmailVerification }`);
  await kit.settled();
  await asAccount.call(ConfirmEmail, {
    t: tokenSent(kit, email, "verifyEmail"),
  });
  return account;
}

export async function invitePerson(kit: AuthApp) {
  // Sign-up, then an organisation: the account owns it. The owner invites a
  // person who has no account yet.
  const { owner, organisation } = await ownerWithOrganisation(kit);
  const asOwner = kit.client(owner.token, { organisation: organisation.id });
  expect(
    (await asOwner.call<{ members: { role: string }[] }>(Members)).members,
  ).toMatchObject([{ role: "owner", isViewer: true }]);
  const email = uniqueEmail("grace");
  const invited = await asOwner.call<{
    inviteMember: { id: string; status: string };
  }>(Invite, { input: { email, name: "Grace Hopper", role: "member" } });
  expect(invited.inviteMember.status).toBe("PENDING");
  await kit.settled();
  return {
    asOwner,
    email,
    organisationId: organisation.id,
    token: tokenSent(kit, email, "invitation"),
  };
}

export async function acceptedMember(kit: AuthApp) {
  const invite = await invitePerson(kit);
  const grace = await verifiedAccount(kit, "Grace Hopper", invite.email);
  await kit.client(grace.token).call(Accept, { token: invite.token });
  return {
    ...invite,
    grace: { id: grace.id },
    asGrace: kit.client(grace.token, { organisation: invite.organisationId }),
  };
}
