import type { PushSubscriptionJson, Recipient } from "@softistx/notify";
import type { CoreMongo, ModuleMongo } from "../../../config/db";
import { invalid } from "../../../core/shared/errors";
import { idOrInvalid } from "../../../core/shared/ids";
import { refusing } from "../notifications.errors";
import type { NotificationKind } from "../notifications.model";
import { inCall, noticeCentre } from "../notifications.notices";
import {
  type NoticeData,
  type NoticeWords,
  type PreferenceInput,
  preferenceChange,
  preferencesOf,
  renderer,
} from "../notifications.utils";

export type NotificationsMongo = ModuleMongo<"notifications">;

export const MAX_IDS = 100;

export interface NoticesDeps {
  mongo: NotificationsMongo;
  core: CoreMongo;
  // `iss` is the request's organisation and `sub` its viewer, never input.
  recipient: Recipient;
  words: NoticeWords;
  // Tells the viewer's other tabs.
  publishRead(unreadCount: number): Promise<void>;
}

export interface NoticeQuery {
  first: number;
  after?: string | null | undefined;
  unread?: boolean | null | undefined;
}

// The viewer's own notices: every read and write is filtered by the recipient,
// so a member never sees or marks another's, nor another organisation's.
export class NoticesService {
  constructor(private readonly deps: NoticesDeps) {}

  private centre() {
    return noticeCentre(this.deps.core);
  }

  // Newest first. The centre words each row; its data says what it is about.
  async list({ first, after, unread }: NoticeQuery) {
    const { core, recipient } = this.deps;
    const page = await inCall({ render: renderer(this.deps.words) }, () =>
      this.centre().notices.list(recipient, {
        first,
        ...(after && { after }),
        ...(unread && { unread }),
      }),
    );
    const stored = await core.db.notifyNotices.findMany({
      filter: { ...recipient, _id: { $in: page.items.map((item) => item.id) } },
    });
    const data = new Map(stored.map((row) => [row._id, row.data]));
    const edges = page.items.map((item) => ({
      cursor: item.id,
      node: {
        ...(data.get(item.id) as NoticeData),
        ...item,
        // The renderer words both, always.
        body: item.body ?? null,
        href: item.href as string,
        kind: item.type as NotificationKind,
      },
    }));
    const { pageInfo, unreadCount, seenUpTo } = page;
    return { edges, pageInfo, unreadCount, seenUpTo };
  }

  // Home's inbox: the newest unread, or the newest of all when none is.
  async latest(limit: number) {
    const unread = await this.list({ first: limit, unread: true });
    const page =
      unread.unreadCount > 0 ? unread : await this.list({ first: limit });
    return {
      unread: unread.unreadCount,
      latest: page.edges.map((edge) => edge.node),
    };
  }

  // Reads `ids`, or every unread notice without them; answers how many were.
  // The outbox rows are marked too: a notice made later is read already.
  async markRead(ids: readonly string[] | null | undefined): Promise<number> {
    if (ids && ids.length > MAX_IDS) {
      throw invalid([{ path: "ids", code: "validation.errors.out-of-range" }]);
    }
    const rowIds = ids?.map((id) => idOrInvalid(id, "ids"));
    const { mongo, recipient, publishRead } = this.deps;
    const now = new Date();
    await mongo.db.notifications.updateMany(
      {
        recipientId: recipient.sub,
        readAt: null,
        ...(rowIds && { _id: { $in: rowIds } }),
      },
      { readAt: now },
    );
    const { store } = this.centre();
    const marked = await store.markRead(
      recipient,
      rowIds?.map((id) => id.toHexString()) ?? "all",
      now,
    );
    if (marked > 0) await publishRead(await store.countUnread(recipient));
    return marked;
  }

  async markSeen(upTo: Date): Promise<boolean> {
    await this.centre().markSeen(this.deps.recipient, upTo);
    return true;
  }

  async preferences() {
    const view = await this.centre().preferences.get(this.deps.recipient);
    return preferencesOf(view);
  }

  async updatePreferences(input: PreferenceInput) {
    const view = await refusing(() =>
      this.centre().preferences.update(
        this.deps.recipient,
        preferenceChange(input),
      ),
    );
    return preferencesOf(view);
  }

  // A device of the viewer's that gets their pushes; the newest subscriber of
  // an endpoint owns it.
  async subscribePush(input: PushSubscriptionJson) {
    return refusing(() =>
      this.centre().subscribePush(this.deps.recipient, input),
    );
  }

  // False when the viewer had no such device: another's is never removed.
  async unsubscribePush(endpoint: string): Promise<boolean> {
    return this.centre().unsubscribePush(this.deps.recipient, endpoint);
  }
}
