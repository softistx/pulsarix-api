import { describe, expect, test } from "bun:test";
import { memberWith, ownerWithOrganisation } from "~/auth";
import { ARCHIVE_FORM_MUTATION } from "~/forms";
import { codeOf } from "~/http";
import { codeOfBody, goodReport } from "~/intake";
import { challengeOf, linkKit, linkOp, sendThrough } from "~/public-link";
import { formsOf, giveForm } from "~/widget-forms";

const OFFLINE = `mutation($id: ID!) {
  takeFormOffline(id: $id) { offlineAt onlineSince publishedAt }
}`;
const ONLINE = `mutation($id: ID!) {
  putFormOnline(id: $id) { offlineAt onlineSince }
}`;
const STATE = `query($id: ID!) {
  form(id: $id) {
    offlineAt onlineSince publishedAt
    links { tab { name } }
    widgetKeys { id }
  }
}`;

interface State {
  offlineAt: string | null;
  onlineSince: string | null;
  publishedAt: string | null;
  links: { tab: { name: string } | null }[];
  widgetKeys: { id: string }[];
}

type Linked = Awaited<ReturnType<typeof linkKit>>;

function callsOf({ kit, form }: Pick<Linked, "kit" | "form">) {
  const { asOwner } = kit;
  const id = form.id;
  return {
    offline: async () =>
      (await asOwner.call<{ takeFormOffline: State }>(OFFLINE, { id }))
        .takeFormOffline,
    online: async () =>
      (await asOwner.call<{ putFormOnline: State }>(ONLINE, { id }))
        .putFormOnline,
    read: async () => (await asOwner.call<{ form: State }>(STATE, { id })).form,
  };
}

const shown = async ({ kit, link }: Linked) => {
  const { body } = await linkOp(kit, "publicFormLink", { key: link.key });
  return body?.data?.["publicFormLink"] as { open: boolean; form: unknown };
};

const offered = async ({ kit }: Linked) => {
  const { body } = await kit.op("widgetForms", {
    publicKey: kit.key.publicKey,
  });
  const config = body?.data?.["widgetForm"] as { forms: { id: string }[] };
  return config.forms.map((form) => form.id);
};

const widgetSend = async ({ kit, form }: Linked) => {
  const { body } = await kit.submit(
    goodReport({ formVersionId: form.published.id }),
  );
  return {
    code: codeOfBody(body),
    fields: body?.errors?.[0]?.extensions?.["fields"],
  };
};

describe("taking a form offline", () => {
  test("closes the public link and the widget, then reopens both", async () => {
    const linked = await linkKit();
    const { offline, online, read } = callsOf(linked);
    await giveForm(linked.kit, linked.form.id);
    const before = await read();
    expect(before.offlineAt).toBeNull();
    expect(before.onlineSince).toBe(before.publishedAt);
    expect((await shown(linked)).open).toBe(true);
    // A page opened before keeps its challenge and version.
    const captcha = await challengeOf(linked.kit, linked.link.key);

    const off = await offline();
    expect(off.offlineAt).not.toBeNull();
    expect(off.onlineSince).toBeNull();
    expect(await shown(linked)).toMatchObject({ open: false, form: null });
    const viaLink = await sendThrough(linked, {}, captcha);
    expect(codeOfBody(viaLink.body)).toBe("intake.errors.key-disabled");
    expect(await offered(linked)).toEqual([]);
    expect(await widgetSend(linked)).toEqual({
      code: "validation.errors.invalid-input",
      fields: [
        expect.objectContaining({
          path: "formVersionId",
          code: "forms.errors.not-found",
        }),
      ],
    });
    // Nothing is undone by it, and twice changes nothing.
    const during = await read();
    expect(during.links).toEqual(before.links);
    expect(during.widgetKeys).toEqual(before.widgetKeys);
    expect(during.publishedAt).toBe(before.publishedAt);
    expect((await offline()).offlineAt).toBe(off.offlineAt);

    const on = await online();
    expect(on.offlineAt).toBeNull();
    expect(Date.parse(on.onlineSince ?? "")).toBeGreaterThan(
      Date.parse(before.onlineSince ?? ""),
    );
    expect((await online()).onlineSince).toBe(on.onlineSince);
    expect((await shown(linked)).open).toBe(true);
    expect(await offered(linked)).toEqual([linked.form.id]);
    expect((await widgetSend(linked)).code).toBeUndefined();
    expect((await sendThrough(linked)).body?.errors).toBeUndefined();
  });

  test("a new version neither reopens it nor moves `onlineSince`", async () => {
    const linked = await linkKit();
    const { offline, read } = callsOf(linked);
    const forms = formsOf(linked.kit);
    const first = await read();
    const again = await forms.publish(linked.form);
    const republished = await read();
    expect(republished.publishedAt).not.toBe(first.publishedAt);
    expect(republished.onlineSince).toBe(first.onlineSince);
    const off = await offline();
    await forms.publish(again);
    expect(await read()).toMatchObject({
      offlineAt: off.offlineAt,
      onlineSince: null,
    });
    expect((await shown(linked)).open).toBe(false);
  });

  test("refuses a form never published or archived, and who may not publish", async () => {
    const linked = await linkKit();
    const { kit, form } = linked;
    const draft = await formsOf(kit).create("Draft");
    for (const mutation of [OFFLINE, ONLINE]) {
      expect(
        codeOf(await kit.asOwner.attempt(mutation, { id: draft.id })),
      ).toBe("forms.errors.not-published");
    }
    const other = await ownerWithOrganisation(kit.kit);
    const stranger = kit.kit.client(other.owner.token, {
      organisation: other.organisation.id,
    });
    expect(codeOf(await stranger.attempt(OFFLINE, { id: form.id }))).toBe(
      "forms.errors.not-found",
    );
    const { token } = await memberWith(
      kit.kit,
      kit.organisation.id,
      kit.owner.token,
      "member",
    );
    const member = kit.kit.client(token, { organisation: kit.organisation.id });
    expect(codeOf(await member.attempt(OFFLINE, { id: form.id }))).toBe(
      "auth.errors.forbidden",
    );
    await kit.asOwner.call(ARCHIVE_FORM_MUTATION, { id: form.id });
    for (const mutation of [OFFLINE, ONLINE]) {
      expect(codeOf(await kit.asOwner.attempt(mutation, { id: form.id }))).toBe(
        "forms.errors.archived",
      );
    }
  });
});
