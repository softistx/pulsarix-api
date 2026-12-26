import { describe, expect, test } from "bun:test";
import { computeOperationCost } from "@softistx/graxia";
import { parse } from "graphql";
import { custom, teamOptions } from "~/form-sending";
import { definitionInput, en } from "~/forms";
import { codeOfBody, intakeKit } from "~/intake";
import { formsOf, giveForm } from "~/widget-forms";
import { persistedOperations } from "../graphql/public.operations";
import { publicSchema } from "../graphql/public.schema";

interface Answer {
  form: {
    formVersionId: string;
    groups: { fields: Record<string, unknown>[] }[];
  } | null;
}

const read = async (
  kit: Awaited<ReturnType<typeof intakeKit>>,
  headers: Record<string, string | null> = {},
) => {
  const { body, response } = await kit.op(
    "widgetForm",
    { publicKey: kit.key.publicKey },
    headers,
  );
  return { body, response, answer: body?.data?.["widgetForm"] as Answer };
};

describe("widgetForm", () => {
  test("answers widgetConfig as before, and no form for a key without one", async () => {
    const kit = await intakeKit();
    const form = await formsOf(kit).published("Report");
    const config = (await kit.config()).body;
    expect((await read(kit)).answer).toEqual({
      ...(config?.data?.["widgetConfig"] as object),
      form: null,
    });
    await giveForm(kit, form.id);
    expect((await kit.config()).body).toEqual(config);
    expect(Object.keys(config?.data?.["widgetConfig"] as object)).toEqual([
      "projectName",
      "locale",
      "enabled",
      "attachments",
    ]);
  });

  test("reads the published version, with the question's own options", async () => {
    const kit = await intakeKit();
    const forms = formsOf(kit);
    const form = await forms.published(
      "Report",
      custom("team", "singleChoice", { options: teamOptions }),
    );
    await giveForm(kit, form.id);
    // A later draft is not shown.
    await forms.save(form, { ...definitionInput(), title: en("Draft title") });

    const { answer } = await read(kit, { "accept-language": "fr" });
    expect(answer.form).toMatchObject({
      formVersionId: form.published.id,
      title: "Contact us",
      intro: "Tell us",
    });
    expect(answer.form?.groups[0]?.fields[1]).toMatchObject({
      id: "team",
      kind: "singleChoice",
      label: "Your team",
      choices: teamOptions,
    });
  });

  test("refuses as widgetConfig does, and hides the form of a disabled key", async () => {
    const kit = await intakeKit();
    const form = await formsOf(kit).published("Report");
    await giveForm(kit, form.id);
    const elsewhere = await read(kit, { origin: "https://evil.test" });
    const asConfig = await kit.config({ origin: "https://evil.test" });
    expect(elsewhere.response.status).toBe(asConfig.response.status);
    expect(codeOfBody(elsewhere.body)).toBe(codeOfBody(asConfig.body));
    expect(codeOfBody(elsewhere.body)).toBeDefined();
    await giveForm(kit, undefined, { active: false });
    expect((await read(kit)).answer).toMatchObject({
      enabled: false,
      form: null,
    });
    const { body } = await kit.op("widgetForms", {
      publicKey: kit.key.publicKey,
    });
    expect(body?.data?.["widgetForm"]).toMatchObject({ forms: [] });
  });

  test("its full selection stays within the cost limit", () => {
    for (const operation of ["widgetForm", "widgetForms"] as const) {
      const total = computeOperationCost({
        schema: publicSchema(),
        document: parse(persistedOperations[operation]),
      });
      expect(total).toBeLessThanOrEqual(5_000);
    }
  });
});
