import { describe, expect, test } from "bun:test";
import { ARCHIVE_FORM_MUTATION, en, LINK_FORM_MUTATION } from "~/forms";
import { codeOfBody, goodReport, intakeKit } from "~/intake";
import { formsOf, giveForm } from "~/widget-forms";

const Unlink = `mutation($projectId: ID!, $formId: ID!) {
  unlinkForm(projectId: $projectId, formId: $formId)
}`;
const Restore = `mutation($id: ID!) { restoreForm(id: $id) { id } }`;

interface Shown {
  id: string;
  formVersionId: string;
  title: string;
}

type Kit = Awaited<ReturnType<typeof intakeKit>>;

const offered = async (
  kit: Kit,
  operation: "widgetForm" | "widgetForms" = "widgetForms",
  headers: Record<string, string> = {},
) => {
  const { body } = await kit.op(
    operation,
    { publicKey: kit.key.publicKey },
    headers,
  );
  return body?.data?.["widgetForm"] as {
    form?: Shown | null;
    forms?: Shown[];
  };
};

const submitted = async (kit: Kit, formVersionId?: string) => {
  (
    kit.limits as unknown as { intakeIpKey: { counts: Map<string, number> } }
  ).intakeIpKey.counts.clear();
  const { body } = await kit.submit(
    goodReport(formVersionId ? { formVersionId } : {}),
  );
  const issues = body?.errors?.[0]?.extensions?.["fields"] as
    | { path: string; code: string }[]
    | undefined;
  return { code: codeOfBody(body), issues };
};

const unknown = [{ path: "formVersionId", code: "forms.errors.not-found" }];

describe("the forms of a widget key", () => {
  test("lists them in the key's order; `form` is the first", async () => {
    const kit = await intakeKit();
    const forms = formsOf(kit);
    const first = await forms.published("First");
    const second = await forms.published("Second");
    expect(await offered(kit)).toMatchObject({ forms: [] });
    await giveForm(kit, [second.id, first.id]);
    const listed = (await offered(kit)).forms ?? [];
    expect(listed.map((form) => [form.id, form.formVersionId])).toEqual([
      [second.id, second.published.id],
      [first.id, first.published.id],
    ]);
    // A widget deployed before the list reads one form.
    expect((await offered(kit, "widgetForm")).form?.formVersionId).toBe(
      second.published.id,
    );
    for (const version of [first.published.id, second.published.id]) {
      expect((await submitted(kit, version)).code).toBeUndefined();
    }
    expect((await submitted(kit)).code).toBeUndefined();
  });

  test("words each form in the reporter's language", async () => {
    const kit = await intakeKit();
    const forms = formsOf(kit);
    const form = await forms.publish(
      await forms.save(await forms.create("Report"), {
        title: [...en("Contact us"), { language: "fr", label: "Écrivez" }],
        intro: en("Tell us"),
        groups: [
          {
            id: "main",
            fields: [
              {
                id: "title",
                source: "title",
                required: true,
                labels: en("Title"),
              },
            ],
          },
        ],
      }),
    );
    await giveForm(kit, form.id);
    const french = await offered(kit, "widgetForms", {
      "accept-language": "fr",
    });
    expect(french.forms?.[0]).toMatchObject({
      title: "Écrivez",
      intro: "Tell us",
    });
    expect((await offered(kit)).forms?.[0]?.title).toBe("Contact us");
  });

  test("leaves out an unlinked or archived form until it is back", async () => {
    const kit = await intakeKit();
    const forms = formsOf(kit);
    const first = await forms.published("First");
    const second = await forms.published("Second");
    await giveForm(kit, [first.id, second.id]);
    const at = { projectId: kit.project.id, formId: first.id };
    const shown = async () =>
      (await offered(kit)).forms?.map((form) => form.id);

    await kit.asOwner.call(Unlink, at);
    expect(await shown()).toEqual([second.id]);
    expect((await submitted(kit, first.published.id)).issues).toMatchObject(
      unknown,
    );
    // The key keeps it, told apart; sending it again is refused.
    const kept = await giveForm(kit, undefined, { label: "Kept" });
    expect(kept.data?.updateWidgetKey.forms).toEqual([
      { id: first.id, name: "First", usable: false },
      { id: second.id, name: "Second", usable: true },
    ]);
    const again = await giveForm(kit, [first.id, second.id]);
    expect(again.errors).toBeDefined();

    await kit.asOwner.call(LINK_FORM_MUTATION, at);
    expect(await shown()).toEqual([first.id, second.id]);
    expect((await submitted(kit, first.published.id)).code).toBeUndefined();

    await kit.asOwner.call(ARCHIVE_FORM_MUTATION, { id: second.id });
    expect(await shown()).toEqual([first.id]);
    expect((await submitted(kit, second.published.id)).issues).toMatchObject(
      unknown,
    );
    await kit.asOwner.call(Restore, { id: second.id });
    expect(await shown()).toEqual([first.id, second.id]);

    // None usable: the built-in form, sent with no version.
    await kit.asOwner.call(Unlink, at);
    await kit.asOwner.call(Unlink, { ...at, formId: second.id });
    expect((await offered(kit, "widgetForm")).form).toBeNull();
    expect((await submitted(kit)).code).toBeUndefined();
  });

  test("takes no form of another project or organisation", async () => {
    const kit = await intakeKit();
    const elsewhere = await intakeKit();
    const forms = formsOf(kit);
    const mine = await forms.published("Mine");
    const spare = await forms.published("Spare");
    const { createProject } = await kit.asOwner.call<{
      createProject: { id: string };
    }>(
      `mutation { createProject(input: { key: "OTH", name: "Other" }) { id } }`,
    );
    const other = await formsOf(kit, createProject.id).published("Other");
    const theirs = await formsOf(elsewhere).published("Theirs");
    await giveForm(kit, mine.id);
    for (const refused of [other.id, theirs.id, [mine.id, mine.id]]) {
      expect((await giveForm(kit, refused)).errors).toBeDefined();
    }
    // Linked to the project, but not on the key.
    for (const version of [spare, other, theirs]) {
      expect((await submitted(kit, version.published.id)).issues).toMatchObject(
        unknown,
      );
    }
    expect((await offered(kit)).forms?.map((form) => form.id)).toEqual([
      mine.id,
    ]);
  });
});
