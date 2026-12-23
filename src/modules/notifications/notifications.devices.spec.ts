import { describe, expect, test } from "bun:test";
import { createMemoryStore } from "@softistx/notify/testing";
import { withAccountDevices } from "./notifications.devices";

const here = { iss: "org-1", sub: "ada" };
const elsewhere = { iss: "org-2", sub: "ada" };
const bob = { iss: "org-1", sub: "bob" };
const endpoint = "https://fcm.googleapis.com/fcm/send/ada";

async function subscribed(...recipients: { iss: string; sub: string }[]) {
  const store = withAccountDevices(createMemoryStore());
  for (const [index, recipient] of recipients.entries()) {
    await store.upsertSubscription({
      id: `device-${index}`,
      ...recipient,
      endpoint,
      keys: { p256dh: "key", auth: "auth" },
      kid: "kid",
      expirationTime: null,
      createdAt: new Date(index),
      lastSuccessAt: null,
    });
  }
  return store;
}

describe("push devices", () => {
  test("a device turned on in one organisation serves every one of its owner's", async () => {
    const store = await subscribed(here);
    for (const recipient of [here, elsewhere]) {
      const [device] = await store.listSubscriptions(recipient);
      expect(device).toMatchObject({ endpoint, ...recipient });
    }
    expect(await store.listSubscriptions(bob)).toEqual([]);
  });

  test("turning it on again in a second organisation keeps one device", async () => {
    const store = await subscribed(here, elsewhere);
    expect(await store.listSubscriptions(here)).toHaveLength(1);
  });

  test("turned off anywhere, it is off everywhere, by its owner only", async () => {
    const store = await subscribed(here);
    expect(await store.deleteSubscriptionByEndpoint(bob, endpoint)).toBe(false);
    expect(await store.deleteSubscriptionByEndpoint(elsewhere, endpoint)).toBe(
      true,
    );
    expect(await store.listSubscriptions(here)).toEqual([]);
  });

  test("a listed device is found, marked and removed by its id, as its recipient's", async () => {
    const store = await subscribed(here);
    const at = new Date(1000);
    for (const recipient of [here, elsewhere]) {
      const [listed] = await store.listSubscriptions(recipient);
      const id = listed?.id ?? "";
      await store.markSubscriptionSuccess(id, at);
      expect(await store.getSubscription(id)).toMatchObject({
        id,
        ...recipient,
        lastSuccessAt: at,
      });
    }
    const [listed] = await store.listSubscriptions(elsewhere);
    expect(await store.deleteSubscription(listed?.id ?? "")).toBe(true);
    expect(await store.listSubscriptions(here)).toEqual([]);
  });
});
