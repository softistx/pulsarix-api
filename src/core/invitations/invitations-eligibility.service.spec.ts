import { describe, expect, test } from "bun:test";
import {
  authApp,
  ownerWithOrganisation,
  signedUp,
  specPassword,
  tokenSent,
  uniqueEmail,
} from "~/auth";
import { codeOf } from "~/http";
import { Accept, Invite, verifiedAccount } from "~/invitations";

const kit = authApp();

describe("sign-up, invite, accept, role change", () => {
  test("an existing account is linked, an expired link is refused, a member cannot be invited", async () => {
    const { owner, organisation } = await ownerWithOrganisation(kit);
    const asOwner = kit.client(owner.token, { organisation: organisation.id });
    const existing = await verifiedAccount(
      kit,
      "Existing Person",
      uniqueEmail(),
    );
    const asExisting = kit.client(existing.token);
    await asOwner.call(Invite, {
      input: { email: existing.email, name: "Existing", role: "viewer" },
    });
    await kit.settled();
    const token = tokenSent(kit, existing.email, "invitation");
    // Anonymous: the invitee signs in first.
    expect(codeOf(await kit.client().attempt(Accept, { token }))).toBe(
      "auth.errors.unauthenticated",
    );
    const accepted = await asExisting.call<{
      acceptInvitation: { linked: boolean };
    }>(Accept, { token });
    expect(accepted.acceptInvitation).toEqual({ linked: true });

    // A member cannot be invited again.
    expect(
      codeOf(
        await asOwner.attempt(Invite, {
          input: { email: existing.email, name: "Existing", role: "member" },
        }),
      ),
    ).toBe("invitations.errors.address-already-member");

    // A second organisation's invitation links the same account.
    const other = await ownerWithOrganisation(kit, "Other Org");
    const asOther = kit.client(other.owner.token, {
      organisation: other.organisation.id,
    });
    await asOther.call(Invite, {
      input: { email: existing.email, name: "Existing", role: "member" },
    });
    await kit.settled();
    const second = tokenSent(kit, existing.email, "invitation");
    const linked = await asExisting.call<{
      acceptInvitation: { linked: boolean };
    }>(Accept, { token: second });
    expect(linked.acceptInvitation).toEqual({ linked: true });
    expect(codeOf(await asExisting.attempt(Accept, { token: second }))).toBe(
      "invitations.errors.invalid",
    );

    // An expired link is refused.
    const late = await verifiedAccount(kit, "Late", uniqueEmail("late"));
    await asOwner.call(Invite, {
      input: { email: late.email, name: "Late", role: "viewer" },
    });
    kit.clock.advance(8 * 24 * 60 * 60 * 1000);
    const again = await kit.client().call<{
      signIn: { session: { token: string } };
    }>(
      `mutation($input: SignInInput!) { signIn(input: $input) { session { token } } }`,
      { input: { email: late.email, password: specPassword } },
    );
    expect(
      codeOf(
        await kit
          .client(again.signIn.session.token)
          .attempt(Accept, { token: tokenSent(kit, late.email, "invitation") }),
      ),
    ).toBe("invitations.errors.invalid");
  });

  test("an invitation sent to another address, or to an unverified one, is refused", async () => {
    const { owner, organisation } = await ownerWithOrganisation(kit);
    const asOwner = kit.client(owner.token, { organisation: organisation.id });
    const email = uniqueEmail("target");
    await asOwner.call(Invite, {
      input: { email, name: "Target", role: "viewer" },
    });
    await kit.settled();
    const token = tokenSent(kit, email, "invitation");
    const stranger = await verifiedAccount(kit, "Stranger", uniqueEmail());
    expect(
      codeOf(await kit.client(stranger.token).attempt(Accept, { token })),
    ).toBe("invitations.errors.invalid");
    const unverified = await signedUp(kit, "Target", email);
    expect(
      codeOf(await kit.client(unverified.token).attempt(Accept, { token })),
    ).toBe("auth.errors.email-unverified");
  });

  test("only an owner invites an owner", async () => {
    const { owner, organisation } = await ownerWithOrganisation(kit);
    const asOwner = kit.client(owner.token, { organisation: organisation.id });
    const admin = await verifiedAccount(kit, "Admin", uniqueEmail("admin"));
    await asOwner.call(Invite, {
      input: { email: admin.email, name: "Admin", role: "admin" },
    });
    await kit.settled();
    await kit
      .client(admin.token)
      .call(Accept, { token: tokenSent(kit, admin.email, "invitation") });
    const asAdmin = kit.client(admin.token, { organisation: organisation.id });
    const refused = await asAdmin.attempt(Invite, {
      input: { email: uniqueEmail(), name: "O", role: "owner" },
    });
    expect(codeOf(refused)).toBe("members.errors.owner-required");
    // An admin invites a member.
    await asAdmin.call(Invite, {
      input: { email: uniqueEmail(), name: "M", role: "member" },
    });
  });

  test("inviting asks for a recent proof of identity (step-up)", async () => {
    const { owner, organisation } = await ownerWithOrganisation(kit);
    const asOwner = kit.client(owner.token, { organisation: organisation.id });
    kit.clock.advance(11 * 60 * 1000);
    expect(
      codeOf(
        await asOwner.attempt(Invite, {
          input: {
            email: uniqueEmail("stale"),
            name: "Stale Invite",
            role: "member",
          },
        }),
      ),
    ).toBe("auth.errors.step-up-required");
  });

  test("listing the pending invitations needs no recent proof", async () => {
    const { owner, organisation } = await ownerWithOrganisation(kit);
    const asOwner = kit.client(owner.token, { organisation: organisation.id });
    await asOwner.call(Invite, {
      input: { email: uniqueEmail("listed"), name: "Listed", role: "member" },
    });
    kit.clock.advance(11 * 60 * 1000);
    const listed = await asOwner.call<{ invitations: { id: string }[] }>(
      `{ invitations(status: PENDING) { id } }`,
    );
    expect(listed.invitations).toHaveLength(1);
  });
});
