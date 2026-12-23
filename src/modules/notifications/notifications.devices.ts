import type { NoticeStore, Recipient } from "@softistx/notify";

// The issuer every device is stored under.
export const DEVICE_ISSUER = "account";

const owner = ({ sub }: Pick<Recipient, "sub">) => ({
  iss: DEVICE_ISSUER,
  sub,
});

// A recipient is a person in one organisation, but a browser holds one push
// subscription and an endpoint has one owner: turned on in a second
// organisation, it would leave the first. Devices therefore belong to the
// account, and each organisation's choices still say what is pushed.
export function withAccountDevices<S extends NoticeStore>(store: S): S {
  return {
    ...store,
    listSubscriptions: (recipient) => store.listSubscriptions(owner(recipient)),
    upsertSubscription: (subscription) =>
      store.upsertSubscription({ ...subscription, ...owner(subscription) }),
    deleteSubscriptionByEndpoint: (recipient, endpoint) =>
      store.deleteSubscriptionByEndpoint(owner(recipient), endpoint),
  };
}
