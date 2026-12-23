import type { PreferencesUpdate, PreferencesView } from "@softistx/notify";
import DataLoader from "dataloader";
import type { LiveProfiles } from "../../core/auth/live-profile";
import { say } from "../../i18n/say";
import type { ActivityRecorded } from "../activity/public";
import type {
  NotificationDocument,
  NotificationKind,
} from "./notifications.model";
import { recipientsOf } from "./notifications.rules";

// What an outbox row tells the notice centre, all strings.
export type NoticeData = {
  projectId: string;
  // The three are null for a new request, which has the report's fields.
  issueId: string | null;
  issueKey: string | null;
  issueTitle: string | null;
  // Absent on the notices made before them.
  reportId?: string | null;
  reportTitle?: string | null;
  projectName?: string | null;
  actorId: string;
  commentId: string | null;
  activityId: string | null;
};

export const noticeData = (row: NotificationDocument): NoticeData => ({
  projectId: row.projectId.toHexString(),
  issueId: row.issueId?.toHexString() ?? null,
  issueKey: row.issueKey,
  issueTitle: row.issueTitle,
  reportId: row.reportId?.toHexString() ?? null,
  reportTitle: row.reportTitle,
  projectName: row.projectName,
  actorId: row.actorId,
  commentId: row.commentId?.toHexString() ?? null,
  activityId: row.activityId?.toHexString() ?? null,
});

// What a list needs to word its rows.
export interface NoticeWords {
  locale: string;
  accountsOf(ids: string[]): Promise<{ id: string; name: string }[]>;
  profiles: LiveProfiles;
}

// The web app's path of the issue; an issue key starts with its project's.
export const issuePath = (key: string) =>
  `/projects/${key.slice(0, key.lastIndexOf("-"))}/issues/${key}`;

// The web app's path of a client request.
export const requestPath = (reportId: string) => `/requests/${reportId}`;

// The short name a request is called by in a notice: the end of its id.
export const requestReference = (reportId: string) =>
  `#${reportId.slice(-6).toUpperCase()}`;

// What a notice is about: the path it opens, its subject's title and the
// values its sentence takes (beside the actor's name).
export function subjectOf(data: NoticeData) {
  if (data.reportId) {
    const title = data.reportTitle ?? "";
    return {
      href: requestPath(data.reportId),
      title,
      values: {
        reference: requestReference(data.reportId),
        project: data.projectName ?? "",
        title,
      },
    };
  }
  const key = data.issueKey ?? "";
  const title = data.issueTitle ?? "";
  return { href: issuePath(key), title, values: { key, title } };
}

// The wording of the notices of one page: the actors' names are read once for
// all of them, live ones first.
export function renderer({ locale, accountsOf, profiles }: NoticeWords) {
  const names = new DataLoader<string, string | undefined>(async (ids) => {
    const [accounts, live] = await Promise.all([
      accountsOf([...ids]),
      profiles.profiles(ids),
    ]);
    const stored = new Map(accounts.map(({ id, name }) => [id, name]));
    return ids.map((id) => live.get(id)?.name || stored.get(id));
  });
  return async (notice: { type: string; data: Record<string, unknown> }) => {
    const data = notice.data as NoticeData;
    const subject = subjectOf(data);
    // No member sends a request: nobody to name.
    const actor = data.reportId
      ? ""
      : (await names.load(data.actorId)) || say("notice.someone", locale);
    return {
      title: say(`notice.title.${notice.type}`, locale, {
        actor,
        ...subject.values,
      }),
      body: subject.title,
      href: subject.href,
    };
  };
}

const channels = { IN_APP: "inApp", PUSH: "push", MAIL: "mail" } as const;
export type ChannelName = keyof typeof channels;
const channelNames = { inApp: "IN_APP", push: "PUSH", mail: "MAIL" } as const;
type Channel = keyof typeof channelNames;

// The centre's preferences as the schema lists them.
export function preferencesOf(view: PreferencesView<NotificationKind>) {
  return {
    preferences: Object.entries(view.value).flatMap(([type, chosen]) =>
      Object.entries(chosen as Record<Channel, boolean>).map(
        ([channel, enabled]) => ({
          type,
          channel: channelNames[channel as Channel],
          enabled,
        }),
      ),
    ),
    disabledChannels: Object.entries(view.disabledBy).flatMap(([type, off]) =>
      Object.keys(off as object).map((channel) => ({
        type,
        channel: channelNames[channel as Channel],
      })),
    ),
    showPreviews: view.showPreviews,
    quietHours: view.quietHours,
    mailDigest: view.mailDigest,
    push: view.push,
  };
}

export interface PreferenceInput {
  preferences?:
    | readonly { type: string; channel: ChannelName; enabled: boolean }[]
    | null
    | undefined;
  showPreviews?: boolean | null | undefined;
  quietHours?:
    | { start: string; end: string; timeZone: string }
    | null
    | undefined;
  mailDigest?: { hour: string; timeZone: string } | null | undefined;
}

// The mutation's arguments as the centre takes them: a setting left out stays,
// a null `quietHours` or `mailDigest` clears it.
export function preferenceChange(
  input: PreferenceInput,
): PreferencesUpdate<NotificationKind> {
  const value: Record<
    string,
    Partial<Record<Channel, boolean>>
  > = Object.create(null);
  for (const { type, channel, enabled } of input.preferences ?? []) {
    value[type] = { ...value[type], [channels[channel]]: enabled };
  }
  const { showPreviews, quietHours, mailDigest } = input;
  return {
    value,
    ...(typeof showPreviews === "boolean" && { showPreviews }),
    ...(quietHours !== undefined && { quietHours }),
    ...(mailDigest !== undefined && { mailDigest }),
  };
}

export const TITLE_CLIP = 200;

// A row to tell one recipient about one journalled change.
export type Wanted = {
  recipientId: string;
  kind: NotificationKind;
  dedupeKey: string;
  recorded: ActivityRecorded;
};

// The recipients the rules name for one journalled change.
export function wantedBy(recorded: ActivityRecorded): Wanted[] {
  const { activity, issue, comment } = recorded;
  const recipients = recipientsOf({
    verb: activity.verb,
    actorId: activity.actorId,
    assigneeId: issue.assigneeId,
    watcherIds: issue.watcherIds,
    changes: recorded.changes,
    mentionIds: comment?.mentionIds ?? [],
  });
  const dedupeKey = (kind: NotificationKind) =>
    kind === "mention" && comment
      ? `mention:${comment.id}`
      : `activity:${activity.id}`;
  return [...recipients].map(([recipientId, kind]) => ({
    recipientId,
    kind,
    dedupeKey: dedupeKey(kind),
    recorded,
  }));
}

export const rowOf = ({ recipientId, kind, dedupeKey, recorded }: Wanted) => ({
  recipientId,
  kind,
  dedupeKey,
  activityId: recorded.activity._id,
  projectId: recorded.issue.projectId,
  issueId: recorded.issue._id,
  issueKey: recorded.issue.key,
  issueTitle: recorded.issue.title.slice(0, TITLE_CLIP),
  actorId: recorded.activity.actorId,
  commentId: recorded.comment?._id ?? null,
});
