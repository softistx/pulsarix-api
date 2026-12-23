import {
  createFakeMailer,
  createFakePushSender,
  createInlineDispatcher,
} from "@softistx/notify/testing";
import { createTestSubscription } from "@softistx/push/testing";
import { type AuthApp, uiOrigin } from "~/auth";
import { coreMongo } from "../src/config/db";
import type { Locale } from "../src/i18n/locale";
import { useDelivery } from "../src/modules/notifications/notifications.delivery";
import { noticeCentre } from "../src/modules/notifications/notifications.notices";
import {
  contactsOf,
  type Directory,
} from "../src/modules/notifications/notifications.recipients";
import { deliveryRender } from "../src/modules/notifications/notifications.render";

export const Subscribe = `mutation($input: PushSubscriptionInput!) {
  subscribePush(input: $input) { id endpoint }
}`;
export const Unsubscribe = `mutation($endpoint: String!) { unsubscribePush(endpoint: $endpoint) }`;

// What a browser hands over, at one of the allowed push services.
export async function device(endpoint: string) {
  const { subscription } = await createTestSubscription(endpoint);
  return { endpoint: subscription.endpoint, keys: subscription.keys };
}

// The accounts and memberships of the spec's janus. `locales` words one
// account in another language.
function directoryOf(kit: AuthApp, locales: Map<string, Locale>): Directory {
  return {
    organisationName: async (id) =>
      (await coreMongo.db.organisations.findById(id))?.name ?? null,
    isMember: async (id, accountId) =>
      (await kit.auth.membership.roleOf(id, accountId)) !== null,
    accounts: async (ids) =>
      new Map(
        (await kit.auth.accounts.user.findMany(ids)).map((account) => [
          account.id,
          {
            name: account.name,
            email: account.email,
            locale: locales.get(account.id) ?? account.locale,
          },
        ]),
      ),
  };
}

// Binds the delivery to fakes and a clock the spec moves; `restore` it.
export function delivering(kit: AuthApp, { push = true } = {}) {
  let now = new Date();
  const clock = () => now;
  const locales = new Map<string, Locale>();
  const inline = createInlineDispatcher({ clock });
  const failing = { next: false };
  const mail = createFakeMailer();
  const pushes = createFakePushSender();
  const directory = directoryOf(kit, locales);
  const restore = useDelivery({
    dispatcher: {
      enqueue: async (job) => {
        if (failing.next) {
          failing.next = false;
          throw new Error("queue down");
        }
        await inline.enqueue(job);
      },
    },
    recipients: contactsOf(directory),
    render: deliveryRender(directory),
    mail,
    baseUrl: uiOrigin,
    ...(push && { push: pushes }),
    clock,
  });
  const centre = noticeCentre(coreMongo);
  inline.handler = centre.deliver;
  return {
    centre,
    mail,
    pushes,
    locales,
    failing,
    restore,
    // Moves the clock and runs what came due.
    async advance(ms: number) {
      now = new Date(now.getTime() + ms);
      await inline.releaseDue();
    },
  };
}
