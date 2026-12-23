import type { Membership } from "../../core/access";
import type { Role } from "../../core/access/roles";
import { requestRecipientsOf } from "./notifications.rules";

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

// Who may triage the requests of an organisation, bound by `createApp` like
// the membership above; with none bound, a new request tells nobody.
export interface TriageTeam extends Membership {
  holders(organisationId: string, role: Role): Promise<string[]>;
  mayTriage(role: Role): boolean;
}
let team: TriageTeam | undefined;
export const useTriageTeam = (bound: TriageTeam) => {
  team = bound;
};

// The members a new request of a project is told to (`requestRecipientsOf`).
export async function requestRecipients(
  organisationId: string,
  leadId: string | null,
): Promise<string[]> {
  const triage = team;
  if (!triage) return [];
  const held = async (id: string) => ({
    id,
    role: await triage.roleOf(organisationId, id),
  });
  const lead = leadId ? await held(leadId) : null;
  const holders = await Promise.all([
    triage.holders(organisationId, "owner"),
    triage.holders(organisationId, "admin"),
  ]);
  const managers = await Promise.all(holders.flat().map(held));
  return requestRecipientsOf(lead, managers, (role) => triage.mayTriage(role));
}
