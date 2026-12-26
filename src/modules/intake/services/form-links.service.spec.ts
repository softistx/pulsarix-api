import { describe, expect, test } from "bun:test";
import { codeOfBody, intakeKit } from "~/intake";
import {
  linkKit,
  linkOp,
  RENEW_LINK,
  SET_LINK,
  setLink,
  storedKeys,
} from "~/public-link";
import { formsOf } from "~/widget-forms";

const LINKS = `query($id: ID!) {
  form(id: $id) { links { publicLink { key active lastUsedAt } } }
}`;

const shown = async (at: Awaited<ReturnType<typeof linkKit>>) =>
  (
    await at.kit.asOwner.call<{
      form: { links: { publicLink: { key: string } | null }[] };
    }>(LINKS, { id: at.form.id })
  ).form.links[0]?.publicLink;

const liveLinks = async (projectId: string) =>
  (await storedKeys(projectId)).filter(
    (key) => key["kind"] === "link" && !key["revokedAt"],
  );

describe("setFormPublicLink", () => {
  test("is read on the project's form, and keeps its address when switched", async () => {
    const at = await linkKit();
    expect(await shown(at)).toMatchObject({ key: at.link.key, active: true });
    const off = await setLink(at.kit, at.form.id, false);
    expect(off).toMatchObject({ key: at.link.key, active: false });
    expect(await setLink(at.kit, at.form.id)).toMatchObject(at.link);
  });

  test("makes one live link when turned on at once", async () => {
    const kit = await intakeKit();
    const form = await formsOf(kit).published("Report");
    const links = await Promise.all(
      Array.from({ length: 5 }, () => setLink(kit, form.id)),
    );
    expect(new Set(links.map((link) => link.key)).size).toBe(1);
    expect(await liveLinks(kit.project.id)).toHaveLength(1);
  });

  test("refuses a form that is not linked", async () => {
    const kit = await intakeKit();
    const body = await kit.asOwner.attempt(SET_LINK, {
      projectId: kit.project.id,
      formId: "0".repeat(24),
      active: true,
    });
    expect(codeOfBody(body)).toBe("forms.errors.not-linked");
  });

  test("leaves the link out of the widget keys and their writes", async () => {
    const at = await linkKit();
    const { widgetKeys } = await at.kit.asOwner.call<{
      widgetKeys: { id: string }[];
    }>(`query($projectId: ID!) { widgetKeys(projectId: $projectId) { id } }`, {
      projectId: at.kit.project.id,
    });
    expect(widgetKeys.map((key) => key.id)).toEqual([at.kit.key.id]);
    const [link] = await liveLinks(at.kit.project.id);
    const body = await at.kit.asOwner.attempt(
      `mutation($id: ID!, $projectId: ID!) { revokeWidgetKey(id: $id, projectId: $projectId) }`,
      { id: String(link?._id), projectId: at.kit.project.id },
    );
    expect(body?.errors).toBeDefined();
    expect(await liveLinks(at.kit.project.id)).toHaveLength(1);
  });
});

describe("renewFormPublicLink", () => {
  test("revokes the address for good and gives a new one", async () => {
    const at = await linkKit();
    const { renewFormPublicLink: renewed } = await at.kit.asOwner.call<{
      renewFormPublicLink: { key: string; active: boolean };
    }>(RENEW_LINK, { projectId: at.kit.project.id, formId: at.form.id });
    expect(renewed.key).not.toBe(at.link.key);
    expect(renewed.active).toBe(true);
    const old = await linkOp(at.kit, "publicFormLink", { key: at.link.key });
    expect(old.status).toBe(404);
    expect(await liveLinks(at.kit.project.id)).toHaveLength(1);
  });
});
