import { describe, expect, test } from "bun:test";
import { memberWith } from "~/auth";
import { DELETE_FORM_MUTATION } from "~/forms";
import { codeOf } from "~/http";
import { intakeKit } from "~/intake";
import { CREATE_KEY_MUTATION, formsOf, giveForm } from "~/widget-forms";

const FORM_KEYS = `query($id: ID!, $projectId: ID!) {
  form(id: $id, projectId: $projectId) { widgetKeys { id label formId } }
}`;
const Revoke = `mutation($id: ID!, $projectId: ID!) {
  revokeWidgetKey(id: $id, projectId: $projectId)
}`;

const fieldOf = (answer: { errors?: unknown }) =>
  (answer.errors as { extensions?: { field?: string } }[] | undefined)?.[0]
    ?.extensions?.field;

describe("the form of a widget key", () => {
  test("takes a published form, keeps it, and clears it with null", async () => {
    const kit = await intakeKit();
    const form = await formsOf(kit).published("Report");
    const given = await giveForm(kit, form.id);
    expect(given.data?.updateWidgetKey.formId).toBe(form.id);
    const renamed = await giveForm(kit, undefined, { label: "Renamed" });
    expect(renamed.data?.updateWidgetKey.formId).toBe(form.id);
    const cleared = await giveForm(kit, null);
    expect(cleared.data?.updateWidgetKey.formId).toBeNull();
    const { createWidgetKey } = await kit.asOwner.call<{
      createWidgetKey: { formId: string };
    }>(CREATE_KEY_MUTATION, {
      input: {
        projectId: kit.project.id,
        label: "Other",
        allowedOrigins: [kit.site],
        formId: form.id,
      },
    });
    expect(createWidgetKey.formId).toBe(form.id);
  });

  test("refuses at formId a draft, an unknown form and another project's", async () => {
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
      expect(fieldOf(refused)).toBe("formId");
    }
  });

  test("a form a key shows cannot be deleted, until the key is revoked", async () => {
    const kit = await intakeKit();
    const form = await formsOf(kit).published("Report");
    await giveForm(kit, form.id, { active: false });
    const vars = { id: form.id, projectId: kit.project.id };
    const listed = await kit.asOwner.call<{
      form: { widgetKeys: object[] };
    }>(FORM_KEYS, vars);
    expect(listed.form.widgetKeys).toEqual([
      { id: kit.key.id, label: "Site", formId: form.id },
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
