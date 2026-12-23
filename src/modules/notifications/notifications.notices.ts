import { dbOf } from "@softistx/alxia-tenancy";
import { createNotify, type Render } from "@softistx/notify";
import { createNoticeStore } from "@softistx/notify-mongo";
import type { CoreMongo } from "../../config/db";
import { noticeCatalogue } from "./notifications.catalogue";
import type { NotificationKind } from "./notifications.model";

export interface CentreOptions {
  // How a listed notice reads, and in which language.
  render: Render<NotificationKind>;
  locale: string;
  // The id of a notice to create: the outbox row's.
  newId: () => string;
  // The time of a notice to create: the row's.
  clock?: () => Date;
}

// The notice centre over the core database. No mail nor push sender is wired:
// the digest of the notification rows stays the only mail, so nothing is ever
// queued.
export function noticeCentre(core: CoreMongo, options: CentreOptions) {
  const store = createNoticeStore(dbOf(core));
  return {
    store,
    ...createNotify({
      catalogue: noticeCatalogue,
      store,
      dispatcher: { enqueue: async () => {} },
      render: options.render,
      recipients: {
        contact: async () => ({ locale: options.locale, canReceive: true }),
      },
      newId: options.newId,
      ...(options.clock && { clock: options.clock }),
    }),
  };
}

// For the callers that never list: they word nothing.
export const unworded: CentreOptions = {
  render: ({ type }) => ({ title: type, href: "/inbox" }),
  locale: "en",
  newId: () => crypto.randomUUID(),
};
