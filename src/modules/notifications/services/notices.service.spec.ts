import { describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import { codeOf } from "~/http";
import {
  AddComment,
  Count,
  type Counted,
  MarkRead,
  mention,
  setup,
} from "~/notifications";
import { subscribe } from "~/sse";

const kit = authApp();

const Words = `query { notices {
  edges { node { type kind title body href issueKey } }
  unreadCount seenUpTo
} }`;
const Preferences = `query { notificationPreferences {
  preferences { type channel enabled }
  disabledChannels { type channel }
  showPreviews
  push { available }
} }`;
const Update = `mutation($preferences: [NotificationPreferenceInput!]) {
  updateNotificationPreferences(preferences: $preferences) {
    preferences { type channel enabled }
  }
}`;

interface Preference {
  type: string;
  channel: string;
  enabled: boolean;
}

const mentioned = async () => {
  const t = await setup(kit);
  const created = await t.issue("Fix the login");
  await t.asOwner.call(AddComment, {
    issueId: created.id,
    input: { body: mention(t.ada.id) },
  });
  return { t, created };
};

describe("the viewer's notices", () => {
  test("a notice is worded with its actor and leads to its issue", async () => {
    const { t, created } = await mentioned();
    const { notices } = await t.as(t.ada.token).call<{
      notices: { edges: { node: { title: string } }[]; seenUpTo: null };
    }>(Words);
    const node = notices.edges[0]?.node;
    expect(node).toMatchObject({
      type: "mention",
      kind: "mention",
      body: "Fix the login",
      issueKey: created.key,
      href: `/projects/ABC/issues/${created.key}`,
    });
    expect(node?.title).toContain(`mentioned you on ${created.key}`);
    expect(notices.seenUpTo).toBeNull();
  });

  test("another organisation's notices are neither read nor marked", async () => {
    const one = await mentioned();
    const two = await setup(kit);
    const [theirs] = await one.t.inbox(one.t.ada.token);
    // A member of the second organisation, then Ada of the first one asking
    // under the second: neither reaches it.
    const stranger = two.as(two.ada.token);
    expect(await two.inbox(two.ada.token)).toEqual([]);
    const marked = await stranger.call<{ markNoticesRead: number }>(MarkRead, {
      ids: [theirs?.id],
    });
    expect(marked.markNoticesRead).toBe(0);
    await stranger.call(MarkRead);
    expect(codeOf(await two.as(one.t.ada.token).attempt(Count))).toBeString();
    const still = await one.t.as(one.t.ada.token).call<Counted>(Count);
    expect(still.notices.unreadCount).toBe(1);
  });

  test("marking read tells the viewer's other tabs; seen is recorded", async () => {
    const { t } = await mentioned();
    const asAda = t.as(t.ada.token);
    const stream = await subscribe<{
      notificationsRead: { unreadCount: number };
    }>(
      kit,
      t.ada.token,
      { organisation: t.organisation.id },
      "subscription { notificationsRead { unreadCount } }",
    );
    await asAda.call(MarkRead);
    expect((await stream.next())?.data?.notificationsRead).toEqual({
      unreadCount: 0,
    });
    await stream.close();

    const upTo = new Date().toISOString();
    await asAda.call(
      `mutation($at: DateTime!) { markNoticesSeen(upTo: $at) }`,
      {
        at: upTo,
      },
    );
    const { notices } = await asAda.call<{ notices: { seenUpTo: string } }>(
      Words,
    );
    expect(new Date(notices.seenUpTo).toISOString()).toBe(upTo);
  });

  test("preferences: the defaults, a change, and the refusals", async () => {
    const { t } = await mentioned();
    const asAda = t.as(t.ada.token);
    const read = async () =>
      (
        await asAda.call<{
          notificationPreferences: { preferences: Preference[] };
        }>(Preferences)
      ).notificationPreferences.preferences;
    const of = (list: Preference[], type: string) =>
      Object.fromEntries(
        list.filter((p) => p.type === type).map((p) => [p.channel, p.enabled]),
      );
    const defaults = await read();
    expect(defaults).toHaveLength(21);
    expect(of(defaults, "mention")).toEqual({
      IN_APP: true,
      PUSH: true,
      MAIL: true,
    });
    expect(of(defaults, "automation")).toMatchObject({ PUSH: false });

    await asAda.call(Update, {
      preferences: [{ type: "mention", channel: "PUSH", enabled: false }],
    });
    expect(of(await read(), "mention")).toMatchObject({
      IN_APP: true,
      PUSH: false,
    });

    const refused = async (type: string, channel: string) =>
      codeOf(
        await asAda.attempt(Update, {
          preferences: [{ type, channel, enabled: false }],
        }),
      );
    expect(await refused("mention", "IN_APP")).toBe(
      "notifications.errors.channel-locked",
    );
    expect(await refused("nothing", "PUSH")).toBe(
      "notifications.errors.unknown-type",
    );
  });
});
