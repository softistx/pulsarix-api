import type { NoticeStore, Recipient } from "@softistx/notify";

// The issuer every device is stored under.
const DEVICE_ISSUER = "account";

const owner = ({ sub }: Pick<Recipient, "sub">) => ({
  iss: DEVICE_ISSUER,
  sub,
});

// The centre delivers only to a device of the notice's own recipient, and asks
// for it by id alone, from a queued job. A device is therefore listed under an
// id that says for which organisation, and read back as that organisation's.
const seenFrom = <T extends { id: string; iss: string }>(
  iss: string,
  device: T,
): T => ({ ...device, iss, id: `${iss}:${device.id}` });

function parse(id: string) {
  const cut = id.lastIndexOf(":");
  return { iss: cut < 0 ? null : id.slice(0, cut), id: id.slice(cut + 1) };
}

// A recipient is a person in one organisation, but a browser holds one push
// subscription and an endpoint has one owner: turned on in a second
// organisation, it would leave the first. Devices therefore belong to the
// account, and each organisation's choices still say what is pushed.
export function withAccountDevices<S extends NoticeStore>(store: S): S {
  return {
    ...store,
    async listSubscriptions(recipient) {
      const devices = await store.listSubscriptions(owner(recipient));
      return devices.map((device) => seenFrom(recipient.iss, device));
    },
    async getSubscription(listed) {
      const { iss, id } = parse(listed);
      const device = await store.getSubscription(id);
      return device && iss ? seenFrom(iss, device) : device;
    },
    upsertSubscription: (subscription) =>
      store.upsertSubscription({ ...subscription, ...owner(subscription) }),
    deleteSubscription: (listed) => store.deleteSubscription(parse(listed).id),
    deleteSubscriptionByEndpoint: (recipient, endpoint) =>
      store.deleteSubscriptionByEndpoint(owner(recipient), endpoint),
    markSubscriptionSuccess: (listed, at) =>
      store.markSubscriptionSuccess(parse(listed).id, at),
  };
}
