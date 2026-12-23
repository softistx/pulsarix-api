import { AsyncLocalStorage } from "node:async_hooks";
import { dbOf } from "@softistx/alxia-tenancy";
import { createNotify, type Notify, type Render } from "@softistx/notify";
import { createNoticeStore } from "@softistx/notify-mongo";
import type { CoreMongo } from "../../config/db";
import { pushEndpointCheck } from "../../config/push";
import { noticeCatalogue } from "./notifications.catalogue";
import { boundDelivery, type Delivery } from "./notifications.delivery";
import { withAccountDevices } from "./notifications.devices";
import type { NotificationKind } from "./notifications.model";

// What one call of the centre brings with it: how a listed notice reads, or
// the id and time of the notice to create (the outbox row's).
export interface CentreCall {
  render?: Render<NotificationKind>;
  id?: string;
  at?: Date;
}

const calls = new AsyncLocalStorage<CentreCall>();

function build(core: CoreMongo, delivery: Delivery) {
  const store = withAccountDevices(createNoticeStore(dbOf(core)));
  const { mail, baseUrl, push } = delivery;
  const centre: Notify<NotificationKind> = createNotify({
    catalogue: noticeCatalogue,
    store,
    // Outside the call's context: a delivery run in process must not take the
    // row's time for its own.
    dispatcher: {
      enqueue: (job) => calls.exit(() => delivery.dispatcher.enqueue(job)),
    },
    render: (notice, context) => {
      const render = calls.getStore()?.render ?? delivery.render;
      return render
        ? render(notice, context)
        : { title: notice.type, href: "/inbox" };
    },
    recipients: {
      // A list words its own rows: nobody to look up.
      contact: async (recipient) =>
        calls.getStore()?.render
          ? { locale: "en", canReceive: true }
          : delivery.recipients.contact(recipient),
    },
    checkEndpoint: pushEndpointCheck,
    // Codes only: a warning's reason may quote what a push service answered.
    onWarning: ({ code }) => console.warn(`notification delivery: ${code}`),
    newId: () => calls.getStore()?.id ?? crypto.randomUUID(),
    clock: () => calls.getStore()?.at ?? delivery.clock?.() ?? new Date(),
    ...(push && { push }),
    ...(mail && baseUrl && { mail, baseUrl }),
  });
  return { store, ...centre };
}

export type NoticeCentre = ReturnType<typeof build>;

let built: { core: CoreMongo; delivery: Delivery; centre: NoticeCentre };

// The application's one notice centre over the core database, built again only
// when what it delivers through changes (boot, a spec).
export function noticeCentre(core: CoreMongo): NoticeCentre {
  const delivery = boundDelivery();
  if (built?.core !== core || built.delivery !== delivery) {
    built = { core, delivery, centre: build(core, delivery) };
  }
  return built.centre;
}

export const inCall = <T>(call: CentreCall, run: () => T): T =>
  calls.run(call, run);
