import type { Role } from "../../core/access";
import type { FieldChange } from "../../core/shared/changes";
import type { ActivityVerb } from "../activity/public";
import type { NotificationKind } from "./notifications.model";

// What a notification is decided from: the journal row's verb, who acted, the
// issue as it now stands and, for a comment, the members it mentions.
export interface NotifyEvent {
  verb: ActivityVerb;
  actorId: string;
  assigneeId: string | null;
  watcherIds: readonly string[];
  changes: readonly FieldChange[];
  mentionIds: readonly string[];
}

const strength: Record<NotificationKind, number> = {
  mention: 3,
  assigned: 2,
  clientReplied: 2,
  clientResolved: 2,
  clientReopened: 2,
  automation: 2,
  timeLogged: 2,
  // Not a change to an issue: the timer sweep of time-tracking.
  timerRunning: 0,
  watchedChange: 1,
  // Not a change to an issue: `requestRecipientsOf`.
  newRequest: 0,
};

const TIME_FIELDS = new Set(["time", "timeAccountId"]);

const timeOnly = (changes: readonly FieldChange[]) =>
  changes.length > 0 && changes.every(({ field }) => TIME_FIELDS.has(field));

// The member a new time entry is for.
const loggedFor = (changes: readonly FieldChange[]) =>
  changes.find(({ field, from }) => field === "timeAccountId" && from === null)
    ?.to ?? null;

// Who is told of an event, and why: at most one kind per recipient (the
// strongest), and never the actor.
//
// - a new comment: the members it mentions, then the issue's watchers;
// - an edited comment: its mentions only (the row dedupes the ones already told);
// - an issue created or changed: the assignee when it is a new one, then the
//   watchers of a change or a move;
// - a reporter's message in a request thread: the assignee and the watchers,
//   as `clientReplied`; a reporter who resolves or reopens a request: the same
//   people, as `clientResolved` or `clientReopened`;
// - time logged for someone else: that member, as `timeLogged`; a change of
//   time alone tells no watcher;
// - a deleted issue or comment: nobody.
export function recipientsOf(
  event: NotifyEvent,
): Map<string, NotificationKind> {
  const found = new Map<string, NotificationKind>();
  const tell = (recipientId: string | null, kind: NotificationKind) => {
    if (!recipientId || recipientId === event.actorId) return;
    const held = found.get(recipientId);
    if (!held || strength[kind] > strength[held]) found.set(recipientId, kind);
  };
  switch (event.verb) {
    case "commented":
      for (const id of event.mentionIds) tell(id, "mention");
      for (const id of event.watcherIds) tell(id, "watchedChange");
      break;
    case "commentEdited":
      for (const id of event.mentionIds) tell(id, "mention");
      break;
    case "created":
      tell(event.assigneeId, "assigned");
      break;
    case "updated":
    case "moved":
      if (event.changes.some((change) => change.field === "assigneeId")) {
        tell(event.assigneeId, "assigned");
      }
      tell(loggedFor(event.changes), "timeLogged");
      if (timeOnly(event.changes)) break;
      for (const id of event.watcherIds) tell(id, "watchedChange");
      break;
    case "clientReplied":
      tell(event.assigneeId, "clientReplied");
      for (const id of event.watcherIds) tell(id, "clientReplied");
      break;
    case "clientResolved":
    case "clientReopened":
      tell(event.assigneeId, event.verb);
      for (const id of event.watcherIds) tell(id, event.verb);
      break;
    default:
      break;
  }
  return found;
}

// A member of the organisation and the role they hold now (null: none).
export interface Held {
  id: string;
  role: Role | null;
}

// Who is told of a new request: the project's lead while they may triage it,
// else the organisation's owners and admins who may.
export function requestRecipientsOf(
  lead: Held | null,
  managers: readonly Held[],
  mayTriage: (role: Role) => boolean,
): string[] {
  const triages = ({ role }: Held) => role !== null && mayTriage(role);
  if (lead && triages(lead)) return [lead.id];
  return [...new Set(managers.filter(triages).map(({ id }) => id))];
}
