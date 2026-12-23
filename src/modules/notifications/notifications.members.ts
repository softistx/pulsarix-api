import type { Membership } from "../../core/access";

// The membership the recipients are checked against, bound by `createApp` (the
// change handlers that record notifications know no request). A process runs
// one app; with none bound (a script), nobody is left out.
let current: Membership | undefined;
export const useRecipientMembers = (membership: Membership) => {
  current = membership;
};

// The entries whose recipient is still a member: who left keeps their place
// among an issue's watchers, and is told nothing. The recipients are only known
// from reads of the write's transaction, so this is asked inside it.
export async function stillMembers<T extends { recipientId: string }>(
  organisationId: string,
  wanted: T[],
): Promise<T[]> {
  const membership = current;
  if (!membership) return wanted;
  const roles = await Promise.all(
    wanted.map(({ recipientId }) =>
      membership.roleOf(organisationId, recipientId),
    ),
  );
  return wanted.filter((_, index) => roles[index] !== null);
}
