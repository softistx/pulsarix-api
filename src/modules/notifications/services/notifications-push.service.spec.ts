import { afterEach, describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import { delivering, device, Subscribe, Unsubscribe } from "~/delivery";
import { codeOf } from "~/http";
import { AddComment, mention, setup } from "~/notifications";

const kit = authApp();
const HOUR = 60 * 60_000;
const ENDPOINT = "https://fcm.googleapis.com/fcm/send";

let restore = () => {};
afterEach(() => restore());

async function team(options?: { push: boolean }) {
  const out = delivering(kit, options);
  restore = out.restore;
  const t = await setup(kit);
  return { out, t };
}

const clockTime = (offset: number) =>
  new Date(Date.now() + offset).toISOString().slice(11, 16);

describe("push", () => {
  test("without a key, subscribing answers push-unavailable", async () => {
    const { t } = await team({ push: false });
    const refused = await t
      .as(t.ada.token)
      .attempt(Subscribe, { input: await device(`${ENDPOINT}/none`) });
    expect(codeOf(refused)).toBe("notifications.errors.push-unavailable");
  });

  test("an endpoint outside the browsers' push services is refused", async () => {
    const { t } = await team();
    const refused = await t.as(t.ada.token).attempt(Subscribe, {
      input: await device("https://push.example.com/x"),
    });
    expect(codeOf(refused)).toBe("notifications.errors.invalid-subscription");
  });

  test("a device is its viewer's own", async () => {
    const { t } = await team();
    const input = await device(`${ENDPOINT}/${t.ada.id}`);
    await t.as(t.ada.token).call(Subscribe, { input });
    const endpoint = input.endpoint;
    const remove = async (token: string) =>
      (
        await t
          .as(token)
          .call<{ unsubscribePush: boolean }>(Unsubscribe, { endpoint })
      ).unsubscribePush;
    expect(await remove(t.bob.token)).toBe(false);
    expect(await remove(t.ada.token)).toBe(true);
  });

  test("a device turned on in one organisation is pushed the notices of another", async () => {
    const { out, t } = await team();
    const other = { iss: "another-organisation", sub: t.ada.id };
    await out.centre.subscribePush(
      other,
      await device(`${ENDPOINT}/${t.ada.id}`),
    );
    const created = await t.issue("Fix the login");
    await t.asOwner.call(AddComment, {
      issueId: created.id,
      input: { body: mention(t.ada.id) },
    });
    await out.advance(HOUR);
    expect(out.pushes.sent).toHaveLength(1);
  });

  test("quiet hours hold a push, whose link names the organisation", async () => {
    const { out, t } = await team();
    await t.as(t.ada.token).call(Subscribe, {
      input: await device(`${ENDPOINT}/${t.ada.id}`),
    });
    await out.centre.preferences.update(
      { iss: t.organisation.id, sub: t.ada.id },
      {
        quietHours: {
          start: clockTime(-HOUR),
          end: clockTime(2 * HOUR),
          timeZone: "UTC",
        },
      },
    );
    const created = await t.issue("Fix the login");
    await t.asOwner.call(AddComment, {
      issueId: created.id,
      input: { body: mention(t.ada.id) },
    });
    expect(out.pushes.sent).toHaveLength(0);
    await out.advance(3 * HOUR);
    expect(out.pushes.sent).toHaveLength(1);
    expect(out.pushes.sent[0]?.payload).toContain(`?org=${t.organisation.id}`);
  });
});
