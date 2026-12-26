import { describe, expect, test } from "bun:test";
import { memberWith } from "~/auth";
import { DELETE_FORM_MUTATION } from "~/forms";
import { codeOf } from "~/http";
import { intakeKit } from "~/intake";
import { CREATE_KEY_MUTATION, formsOf, giveForm } from "~/widget-forms";

const FORM_KEYS = `query($id: ID!) {
  form(id: $id) { widgetKeys { id label formIds } }
}`;
const Revoke = `mutation($id: ID!, $projectId: ID!) {
  revokeWidgetKey(id: $id, projectId: $projectId)
}`;

const fieldOf = (answer: { errors?: unknown }) =>
  (answer.errors as { extensions?: { field?: string } }[] | undefined)?.[0]
    ?.extensions?.field;

describe("the forms of a widget key, for its staff", () => {
  test("takes published forms, keeps them, and clears them", async () => {
    const kit = await intakeKit();
    const form = await formsOf(kit).published("Report");
    const given = await giveForm(kit, form.id);
    expect(given.data?.updateWidgetKey.formIds).toEqual([form.id]);
    const renamed = await giveForm(kit, undefined, { label: "Renamed" });
    expect(renamed.data?.updateWidgetKey.formIds).toEqual([form.id]);
    const cleared = await giveForm(kit, null);
    expect(cleared.data?.updateWidgetKey.formIds).toEqual([]);
    const { createWidgetKey } = await kit.asOwner.call<{
      createWidgetKey: { formIds: string[] };
    }>(CREATE_KEY_MUTATION, {
      input: {
        projectId: kit.project.id,
        label: "Other",
        allowedOrigins: [kit.site],
        formIds: [form.id],
      },
    });
    expect(createWidgetKey.formIds).toEqual([form.id]);
  });

  test("refuses at formIds.<i> a draft, an unknown form and another project's", async () => {
    const kit = await intakeKit();
    const draft = await formsOf(kit).create("Draft");
    const { createProject: other } = await kit.asOwner.call<{
      createProject: { id: string };
    }>(
      `mutation { createProject(input: { key: "OTH", name: "Other" }) { id } }`,
    );
    const theirs = await formsOf(kit, other.id).published("Theirs");
    for (const [formId, code] of [
      [draft.id, "forms.errors.not-published"],
      ["0".repeat(24), "forms.errors.not-found"],
      [theirs.id, "projects.errors.wrong-project"],
    ] as const) {
      const refused = await giveForm(kit, formId);
      expect(codeOf(refused)).toBe(code);
      expect(fieldOf(refused)).toBe("formIds.0");
    }
  });

  test("a form a key lists cannot be deleted, until the key is revoked", async () => {
    const kit = await intakeKit();
    const form = await formsOf(kit).published("Report");
    await giveForm(kit, form.id, { active: false });
    const vars = { id: form.id };
    const listed = await kit.asOwner.call<{
      form: { widgetKeys: object[] };
    }>(FORM_KEYS, vars);
    expect(listed.form.widgetKeys).toEqual([
      { id: kit.key.id, label: "Site", formIds: [form.id] },
    ]);
    const member = await memberWith(
      kit.kit,
      kit.organisation.id,
      kit.owner.token,
      "member",
    );
    const seen = await kit.kit
      .client(member.token, { organisation: kit.organisation.id })
      .call<{ form: { widgetKeys: null } }>(FORM_KEYS, vars);
    expect(seen.form.widgetKeys).toBeNull();
    expect(codeOf(await kit.asOwner.attempt(DELETE_FORM_MUTATION, vars))).toBe(
      "forms.errors.in-use",
    );
    await kit.asOwner.call(Revoke, {
      id: kit.key.id,
      projectId: kit.project.id,
    });
    const deleted = await kit.asOwner.attempt(DELETE_FORM_MUTATION, vars);
    expect(deleted.errors).toBeUndefined();
  });
});
