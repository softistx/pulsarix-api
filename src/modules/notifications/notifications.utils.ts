import type { PreferencesUpdate, PreferencesView } from "@softistx/notify";
import DataLoader from "dataloader";
import type { LiveProfiles } from "../../core/auth/live-profile";
import { say } from "../../i18n/say";
import type {
  NotificationDocument,
  NotificationKind,
} from "./notifications.model";

// What an outbox row tells the notice centre, all strings.
export type NoticeData = {
  projectId: string;
  issueId: string;
  issueKey: string;
  issueTitle: string;
  actorId: string;
  commentId: string | null;
  activityId: string | null;
};

export const noticeData = (row: NotificationDocument): NoticeData => ({
  projectId: row.projectId.toHexString(),
  issueId: row.issueId.toHexString(),
  issueKey: row.issueKey,
  issueTitle: row.issueTitle,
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
    const actor =
      (await names.load(data.actorId)) || say("notice.someone", locale);
    return {
      title: say(`notice.title.${notice.type}`, locale, {
        actor,
        key: data.issueKey,
      }),
      body: data.issueTitle,
      href: issuePath(data.issueKey),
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
