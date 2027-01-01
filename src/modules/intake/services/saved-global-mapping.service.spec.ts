import { describe, expect, test } from "bun:test";
import { createField, custom, SetMappings, teamOptions } from "~/form-sending";
import { definitionInput, en } from "~/forms";
import { CreateGlobal } from "~/global-fields";
import { goodReport, intakeKit } from "~/intake";
import { formsOf, giveForm } from "~/widget-forms";

const AsGlobal = `mutation($id: ID!, $version: Int!) {
  saveFormQuestionAsGlobalField(id: $id, version: $version, questionId: "team", name: "Squad") {
    draft { groups { fields { id options { id } } } }
  }
}`;
const Version = `query($id: ID!) { form(id: $id) { version } }`;
const Read = `query($id: ID!) { form(id: $id) {
  draft { groups { fields { id options { id label colour } } } }
} }`;
interface Draft {
  draft: {
    groups: {
      fields: {
        id: string;
        options: { id: string; label: string; colour: string }[];
      }[];
    }[];
  };
}
const Suggested = `query($id: ID!) {
  clientReport(id: $id) {
    suggestedFieldValues { value { fieldId optionIds } }
  }
}`;
const Links = `query($key: String!) { project(key: $key) {
  formLinks { mappings {
    questionId customFieldId broken options { optionId fieldOptionId }
  } }
} }`;

interface Mapping {
  questionId: string;
  customFieldId: string;
  broken: boolean;
  options: { optionId: string; fieldOptionId: string }[];
}

// A choice question mapped by hand to a project field, then saved as a global
// field, which gives its options new ids in the draft.
async function world() {
  const kit = await intakeKit();
  const { asOwner, project } = kit;
  const own = await createField(kit, "Own", "singleChoice", {
    options: teamOptions.map(({ label, colour }) => ({ label, colour })),
  });
  const blue = own.options[1]?.id as string;
  const forms = formsOf(kit);
  const form = await forms.published(
    "Report",
    custom("team", "singleChoice", { options: teamOptions }),
  );
  const at = { projectId: project.id, formId: form.id };
  const map = (mappings: object[]) =>
    asOwner.attempt(SetMappings, { ...at, mappings });
  await map([
    {
      questionId: "team",
      customFieldId: own.id,
      options: teamOptions.map(({ id }, index) => ({
        optionId: id,
        fieldOptionId: own.options[index]?.id,
      })),
    },
  ]);
  await giveForm(kit, form.id);
  const mapping = async () => {
    const data = await asOwner.call<{
      project: { formLinks: { mappings: Mapping[] }[] };
    }>(Links, { key: "ABC" });
    return data.project.formLinks[0]?.mappings[0] as Mapping;
  };
  const saveBack = async () => {
    const { broken: _, ...read } = await mapping();
    return await map([read]);
  };
  const asGlobal = async () => {
    const { form: stored } = await asOwner.call<{ form: { version: number } }>(
      Version,
      { id: form.id },
    );
    const data = await asOwner.call<{
      saveFormQuestionAsGlobalField: {
        draft: {
          groups: { fields: { id: string; options: { id: string }[] }[] }[];
        };
      };
    }>(AsGlobal, { id: form.id, version: stored.version });
    const fields = data.saveFormQuestionAsGlobalField.draft.groups.flatMap(
      (group) => group.fields,
    );
    return fields.find((field) => field.id === "team")?.options[1]
      ?.id as string;
  };
  const republish = async () => {
    const { form: stored } = await asOwner.call<{ form: { version: number } }>(
      Version,
      { id: form.id },
    );
    return forms.publish({ id: form.id, version: stored.version });
  };
  const draft = async (fields: object[]) => {
    const { form: stored } = await asOwner.call<{ form: { version: number } }>(
      Version,
      { id: form.id },
    );
    return forms.save(
      { id: form.id, version: stored.version },
      { ...definitionInput(...fields), intro: en("Tell us") },
    );
  };
  // The same options under the same ids, no longer linked.
  const detach = async () => {
    const { form: stored } = await asOwner.call<{ form: Draft }>(Read, {
      id: form.id,
    });
    const [question] = stored.draft.groups
      .flatMap((group) => group.fields)
      .filter((field) => field.id === "team");
    await draft([
      custom("team", "singleChoice", {
        customFieldId: null,
        options: question?.options,
      }),
    ]);
  };
  // Another global field with these options, the question linked to it.
  const linkBySave = async (labels = ["Red", "Blue"]) => {
    const { createGlobalCustomField: global } = await asOwner.call<{
      createGlobalCustomField: { id: string; options: { id: string }[] };
    }>(CreateGlobal, {
      input: {
        name: `Crew ${labels[0]}`,
        kind: "singleChoice",
        options: labels.map((label) => ({ label, colour: "#ff0000" })),
      },
    });
    await draft([custom("team", "singleChoice", { customFieldId: global.id })]);
    return global.options.map((option) => option.id);
  };
  const send = async (versionId: string, optionId: string) => {
    const { body } = await kit.submit(
      goodReport({
        formVersionId: versionId,
        answers: [{ fieldId: "team", optionIds: [optionId] }],
      }),
    );
    const data = body?.data as unknown as {
      submitClientReport: { reportId: string };
    };
    return data.submitClientReport.reportId;
  };
  const suggested = async (id: string) => {
    const data = await asOwner.call<{
      clientReport: {
        suggestedFieldValues: {
          value: { fieldId: string; optionIds: string[] };
        }[];
      };
    }>(Suggested, { id });
    return data.clientReport.suggestedFieldValues.find(
      (one) => one.value.fieldId === own.id,
    )?.value.optionIds;
  };
  return {
    form,
    own,
    blue,
    mapping,
    saveBack,
    asGlobal,
    detach,
    linkBySave,
    republish,
    send,
    suggested,
  };
}

describe("a hand-made mapping of a question saved as a global field", () => {
  test("fills the field from both versions, and saves back as read", async () => {
    const w = await world();
    const moved = await w.asGlobal();
    expect(moved).not.toBe("blue");
    const before = await w.send(w.form.published.id, "blue");
    expect((await w.saveBack()).errors).toBeUndefined();
    const next = await w.republish();
    const after = await w.send(next.published.id, moved);
    expect(await w.suggested(before)).toEqual([w.blue]);
    expect(await w.suggested(after)).toEqual([w.blue]);
    expect((await w.saveBack()).errors).toBeUndefined();
    const read = await w.mapping();
    expect(read.broken).toBe(false);
    expect(read.options.map((pair) => pair.optionId)).toContain(moved);
    // Saved back under the new ids, both versions still fill the field.
    expect(await w.suggested(before)).toEqual([w.blue]);
    expect(await w.suggested(after)).toEqual([w.blue]);
  }, 30_000);

  test("keeps filling it once the question is detached again", async () => {
    const w = await world();
    const moved = await w.asGlobal();
    await w.detach();
    const next = await w.republish();
    const after = await w.send(next.published.id, moved);
    expect(await w.suggested(after)).toEqual([w.blue]);
    expect((await w.mapping()).broken).toBe(false);
  }, 30_000);

  test("keeps filling it when a save links the question", async () => {
    const w = await world();
    const ids = await w.linkBySave();
    const next = await w.republish();
    const before = await w.send(w.form.published.id, "blue");
    const after = await w.send(next.published.id, ids[1] as string);
    expect(await w.suggested(before)).toEqual([w.blue]);
    expect(await w.suggested(after)).toEqual([w.blue]);
    expect((await w.saveBack()).errors).toBeUndefined();
  }, 30_000);

  test("marks it broken when no pair names an option of the question", async () => {
    const w = await world();
    await w.asGlobal();
    // Linked to a field whose options have other labels.
    await w.linkBySave(["Green", "Yellow"]);
    await w.republish();
    expect((await w.mapping()).broken).toBe(true);
  }, 30_000);
});
