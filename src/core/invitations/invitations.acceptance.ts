import { OptimisticLockError } from "@softistx/mongo";
import type { CoreMongo } from "../../config/db";
import { authCall } from "../accounts";
import type { Auth } from "../auth";
import type { Viewer } from "../auth/viewer";
import { fail } from "../shared/errors";
import { assertNotSuspended } from "../tenancy/suspension";
import { alreadyMember, invalidInvitation } from "./invitations.errors";
import type { InvitationDocument } from "./invitations.issue";
import { sha256 } from "./invitations.token";

// What `acceptInvitation` answers: `linked`, always true (the signed-in viewer
// joined the organisation). `signIn` stays null: the sign-in is Clavix's.
export interface AcceptedInvitation {
  linked: true;
  signIn: null;
}

const linked: AcceptedInvitation = { linked: true, signIn: null };

// The invitation must be the viewer's own: the address it was sent to is the
// viewer's, which Clavix proves (verified).
function checkViewer(
  viewer: Pick<Viewer, "email" | "emailVerified">,
  invitationEmail: string,
) {
  if (!viewer.emailVerified) {
    throw fail("auth.errors.email-unverified", { status: 403 });
  }
  const same =
    viewer.email.trim().toLowerCase() === invitationEmail.trim().toLowerCase();
  if (!same) throw invalidInvitation();
}

// Accepting an invitation of an organisation, from its mail's link, by the
// signed-in viewer (a new invitee signs up at Clavix first): the viewer's
// verified e-mail must be the invitation's, and the invitation's role in the
// organisation is granted to the viewer's account.
export class AcceptanceService {
  constructor(
    private readonly core: CoreMongo,
    private readonly auth: Pick<Auth, "membership" | "clock">,
    // Where a failure nobody can be told about goes (the app has no logger of
    // its own: the console, which the host collects).
    private readonly log: (
      message: string,
      error: unknown,
    ) => void = console.error,
  ) {}

  async accept(
    token: string,
    viewer: Pick<Viewer, "id" | "email" | "emailVerified">,
  ): Promise<AcceptedInvitation> {
    const invitation = await this.core.db.invitations.findFirst({
      tokenHash: sha256(token),
    });
    const now = this.auth.clock.now();
    if (invitation?.status !== "PENDING" || invitation.expiresAt <= now) {
      throw invalidInvitation();
    }
    const organisation = await this.core.db.organisations.findById(
      invitation.organisationId,
    );
    if (organisation?.status !== "active") throw invalidInvitation();
    checkViewer(viewer, invitation.email);
    assertNotSuspended(organisation);
    // `rolesOf`, not `roleOf`: an account holding two roles is a member too.
    if (
      (
        await this.auth.membership.rolesOf(
          invitation.organisationId.toHexString(),
          viewer.id,
        )
      ).length > 0
    ) {
      throw alreadyMember();
    }
    await authCall(() => this.join(invitation, viewer.id));
    return linked;
  }

  // CLAIMS the invitation first (PENDING to ACCEPTED, under the optimistic
  // lock, so one acceptance wins and a revoke or a resend that landed since
  // the read makes the claim lose), THEN gives the role: a revoked invitation
  // grants no role (the janus writes of `asUser`, account, proof and password,
  // came before the claim, and stay). A grant that fails puts the invitation
  // back to PENDING (`release`), still usable, and rethrows.
  private async join(invitation: InvitationDocument, accountId: string) {
    const invitations = this.core.as(accountId).db.invitations;
    let claimed: InvitationDocument;
    try {
      claimed = await invitations.update(invitation._id, {
        status: "ACCEPTED",
        acceptedBy: accountId,
        version: invitation.version,
      });
    } catch (error) {
      if (error instanceof OptimisticLockError) throw invalidInvitation();
      throw error;
    }
    try {
      await this.auth.membership.assign(
        invitation.organisationId.toHexString(),
        accountId,
        invitation.role,
      );
    } catch (error) {
      await this.release(claimed, accountId);
      throw error;
    }
  }

  // The compensation of a failed grant: the claimed invitation is PENDING
  // again. A failed put-back is tried once more (a dropped connection is
  // usually over by then), but never after an `OptimisticLockError`: that means
  // the invitation changed under us (revoked, or already put back), and a retry
  // would only overwrite it. Before logging, the invitation is read again: only
  // one still ACCEPTED is stuck (no role, its link spent, an admin issues a
  // fresh invitation); one already PENDING or revoked needs nothing. The
  // grant's error is the one thrown either way.
  private async release(claimed: InvitationDocument, accountId: string) {
    const invitations = this.core.as(accountId).db.invitations;
    let failure: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await invitations.update(claimed._id, {
          status: "PENDING",
          acceptedBy: null,
          version: claimed.version,
        });
        return;
      } catch (error) {
        failure = error;
        if (error instanceof OptimisticLockError) break;
      }
    }
    try {
      const current = await invitations.findById(claimed._id);
      if (current && current.status !== "ACCEPTED") return;
    } catch {
      // Unreadable: treat it as stuck and log.
    }
    this.log(
      `invitation ${claimed._id.toHexString()}: could not put it back to PENDING after a failed grant (its link is spent; issue a fresh invitation)`,
      failure,
    );
  }
}
