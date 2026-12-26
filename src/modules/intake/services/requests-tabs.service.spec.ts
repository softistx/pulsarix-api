import { describe, expect, test } from "bun:test";
import { sendingKit } from "~/form-sending";
import { codeOf } from "~/http";
import { send as sendBuiltIn } from "~/public-state";
import { formsOf, giveForm } from "~/widget-forms";

const List = `query($projectId: ID, $filter: ClientReportFilter) {
  clientReports(projectId: $projectId, filter: $filter) { nodes { id } }
}`;
const Counts = `query($projectId: ID, $formIds: [ID!], $builtInForm: Boolean, $defaultTab: Boolean) {
  clientReportCounts(projectId: $projectId, formIds: $formIds, builtInForm: $builtInForm, defaultTab: $defaultTab) { total }
}`;
const Tabs = `query($projectId: ID!) {
  clientReportTabs(projectId: $projectId) {
    defaultTab { new total }
    forms { formId name processing linked tab { name order } counts { new total } }
  }
}`;
const SetTab = `mutation($projectId: ID!, $formId: ID!, $tab: FormTabInput) {
  setFormTab(projectId: $projectId, formId: $formId, tab: $tab) { id }
}`;
const Unlink = `mutation($projectId: ID!, $formId: ID!) {
  unlinkForm(projectId: $projectId, formId: $formId)
}`;

// One request sent with a form that has its own tab, one with the built-in form.
async function tabbed() {
  const { kit, form, send } = await sendingKit();
  const projectId = kit.project.id;
  const tab = (formId: string, name: string) =>
    kit.asOwner.call(SetTab, { projectId, formId, tab: { name, order: 1 } });
  await tab(form.id, "Ideas");
  const own = (await send([{ fieldId: "team", optionIds: ["red"] }]))
    .id as string;
  await giveForm(kit, null);
  const builtIn = await sendBuiltIn(kit);
  const ids = async (filter: object, project: string | null = projectId) => {
    const { clientReports } = await kit.asOwner.call<{
      clientReports: { nodes: { id: string }[] };
    }>(List, { projectId: project, filter });
    return clientReports.nodes.map((node) => node.id).sort();
  };
  const tabs = async () =>
    (
      await kit.asOwner.call<{
        clientReportTabs: {
          defaultTab: { total: number };
          forms: { formId: string; linked: boolean }[];
        };
      }>(Tabs, { projectId })
    ).clientReportTabs;
  return { kit, form, projectId, tab, own, builtIn, ids, tabs };
}

describe("request tabs", () => {
  test("filters by form, the built-in one and the default tab", async () => {
    const { kit, form, projectId, own, builtIn, ids } = await tabbed();
    const both = [own, builtIn].sort();
    expect(await ids({})).toEqual(both);
    expect(await ids({}, null)).toEqual(both);
    expect(await ids({ formIds: [form.id] })).toEqual([own]);
    expect(await ids({ formIds: [form.id] }, null)).toEqual([own]);
    expect(await ids({ builtInForm: true })).toEqual([builtIn]);
    expect(await ids({ formIds: [form.id], builtInForm: true })).toEqual(both);
    expect(await ids({ defaultTab: true })).toEqual([builtIn]);
    expect(await ids({ formIds: ["0".repeat(24)] })).toEqual([]);
    const { clientReportCounts } = await kit.asOwner.call<{
      clientReportCounts: { total: number };
    }>(Counts, { projectId, formIds: [form.id] });
    expect(clientReportCounts.total).toBe(1);
    expect(
      codeOf(await kit.asOwner.attempt(Counts, { defaultTab: true })),
    ).toBe("validation.errors.invalid-input");
  });

  test("counts each tab, keeping an unlinked form's while it holds requests", async () => {
    const { kit, form, projectId, tab, tabs } = await tabbed();
    const empty = await formsOf(kit).published("Empty");
    await tab(empty.id, "Nothing");
    const before = await tabs();
    expect(before.defaultTab).toEqual({ new: 1, total: 1 } as never);
    expect(before.forms.map((one) => one.formId).sort()).toEqual(
      [form.id, empty.id].sort(),
    );
    for (const formId of [form.id, empty.id]) {
      await kit.asOwner.call(Unlink, { projectId, formId });
    }
    expect((await tabs()).forms).toEqual([
      {
        formId: form.id,
        name: "Report",
        processing: "ticket",
        linked: false,
        tab: { name: "Ideas", order: 1 },
        counts: { new: 1, total: 1 },
      } as never,
    ]);
  });
});
