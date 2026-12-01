import type { Context } from "../../http/context";
import { requirePermission, requireViewer } from "../access";
import type { InvitationDocument } from "./invitations.issue";

// The invitations service once the viewer manages members (`member:manage`),
// for reading the pending invitations: no promotion, so no fresh proof.
export async function readerServices(ctx: Context) {
  const { tenant, member } = await requirePermission(ctx, "member:manage");
  return ctx.services.invitations(tenant, member, requireViewer(ctx).id);
}

// The same, for inviting, resending and revoking. Inviting with a role is a
// promotion: it asks for a recent proof of identity.
export async function managerServices(ctx: Context) {
  const { tenant, member } = await requirePermission(ctx, "member:manage");
  const viewer = requireViewer(ctx);
  ctx.services.requireFresh(viewer);
  return ctx.services.invitations(tenant, member, viewer.id);
}

// The key of one invitation mail: the invitation and its expiry, which a
// resend renews with its new token. Every try of one send shares it, so the
// mail provider never delivers it twice; a resend is another mail, another key.
// Only ids and a timestamp: no token, no address.
export function invitationMailKey(invitation: InvitationDocument): string {
  return `invitation/${invitation._id.toHexString()}/${invitation.expiresAt.getTime()}`;
}
