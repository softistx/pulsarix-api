import type { AuthApp } from "./auth";
import { tokenSent } from "./auth-links";

export const specPassword = "a long password";

let counter = 0;

const nextSlug = () => {
  counter += 1;
  return `org-${Date.now().toString(36)}-${counter}`;
};
// An e-mail address no other spec uses: janus's accounts live in the run's one
// core database and specs do not clear them.
export const uniqueEmail = (name = "ada") => {
  counter += 1;
  return `${name}.${Date.now().toString(36)}.${counter}@pulsarix.test`;
};

// The query pieces every spec repeats.
export const signUpMutation = `mutation($input: SignUpInput!) {
  signUp(input: $input) { status session { token viewer { id email } } }
}`;

// A new account through the API, signed in: its session token.
export async function signedUp(
  kit: AuthApp,
  name = "Ada Lovelace",
  address?: string,
) {
  const email = address ?? uniqueEmail();
  const data = await kit.client().call<{
    signUp: { session: { token: string; viewer: { id: string } } };
  }>(signUpMutation, { input: { email, password: specPassword, name } });
  return {
    email,
    name,
    id: data.signUp.session.viewer.id,
    token: data.signUp.session.token,
  };
}

export type SpecAccount = Awaited<ReturnType<typeof signedUp>>;

// A new account that creates an organisation and so owns it.
export async function ownerWithOrganisation(kit: AuthApp, name = "North Star") {
  const owner = await signedUp(kit);
  const data = await kit.client(owner.token).call<{
    createOrganisation: { organisation: { id: string; slug: string } };
  }>(
    `mutation($input: CreateOrganisationInput!) {
      createOrganisation(input: $input) { role organisation { id slug } }
    }`,
    {
      input: { name, slug: nextSlug() },
    },
  );
  return { owner, organisation: data.createOrganisation.organisation };
}

export const InviteMember = `mutation($input: InviteMemberInput!) { inviteMember(input: $input) { id } }`;
export const AcceptInvitation = `mutation($token: String!) {
  acceptInvitation(token: $token) { linked }
}`;
const ConfirmEmail = `mutation($t: String!) {
  confirmEmailVerification(token: $t) { id }
}`;

// A member of the organisation with `role`, invited by the owner: the invitee
// signs up, proves the address and accepts as the signed-in viewer. Their id
// and session token.
export async function memberWith(
  kit: AuthApp,
  organisation: string,
  ownerToken: string,
  role: "owner" | "admin" | "member" | "viewer",
) {
  const email = uniqueEmail(role);
  await kit.client(ownerToken, { organisation }).call(InviteMember, {
    input: { email, name: role, role },
  });
  await kit.settled();
  const account = await signedUp(kit, role, email);
  const asAccount = kit.client(account.token);
  await asAccount.call(`mutation { requestEmailVerification }`);
  await kit.settled();
  await asAccount.call(ConfirmEmail, {
    t: tokenSent(kit, email, "verifyEmail"),
  });
  await asAccount.call(AcceptInvitation, {
    token: tokenSent(kit, email, "invitation"),
  });
  return { id: account.id, token: account.token, email };
}

// Proves an account's e-mail the way a mailed link does, server side: a second
// factor is only set up after it (`auth.errors.email-unverified`).
export async function proveEmail(kit: AuthApp, email: string) {
  const users = kit.auth.accounts.user;
  const user = await users.findByEmail(email);
  if (!user) throw new Error(`no account for ${email}`);
  if (user.emailVerified) return;
  const { token } = await users.verifyEmail.send(user);
  await users.verifyEmail.confirm(token);
}
