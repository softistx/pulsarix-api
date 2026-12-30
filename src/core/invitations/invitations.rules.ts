import type { Viewer } from "../auth/viewer";
import { fail } from "../shared/errors";
import { invalidInvitation } from "./invitations.errors";

// The invitation must be the viewer's own: the address it was sent to is the
// viewer's, which Clavix proves (verified).
export function checkViewer(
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
