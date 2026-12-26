import { describe, expect, test } from "bun:test";
import { computeOperationCost } from "@softistx/graxia";
import { parse } from "graphql";
import { schema } from "@/http/schema";
import { memberWith } from "~/auth";
import {
  ArchiveField,
  FormAnswers,
  sendingKit,
  UpdateField,
} from "~/form-sending";
import { codeOf } from "~/http";
import { reportOf } from "~/public-state";

const shown = "fieldId kind text number date optionIds personId";
const Suggested = `query($id: ID!) {
  clientReport(id: $id) {
    suggestedFieldValues { issueTypes value { ${shown} } }
  }
}`;
const CreateIssues = `mutation($id: ID!, $issues: [NewIssueFromReportInput!]!, $projectId: ID!) {
  createIssuesFromClientReport(id: $id, issues: $issues, projectId: $projectId) {
    issues { id fields { ${shown} } }
  }
}`;
const Issues = `query($id: ID!) { issues(projectId: $id) { nodes { id } } }`;
const Created = `query($issueId: ID) {
  activity(issueId: $issueId) { nodes { verb changes { field } } }
}`;

interface Value {
  fieldId: string;
  text: string | null;
  number: number | null;
  optionIds: string[] | null;
}

async function world() {
  const form = await sendingKit();
  const { id } = await form.send([
    { fieldId: "team", optionIds: [form.red] },
    { fieldId: "seats", number: 12 },
    { fieldId: "since", date: "2026-01-02" },
    { fieldId: "plan", text: "pro" },
  ]);
  const { kit } = form;
  const suggested = async () =>
    (
      await kit.asOwner.call<{
        clientReport: {
          suggestedFieldValues: { issueTypes: string[]; value: Value }[];
        };
      }>(Suggested, { id })
    ).clientReport.suggestedFieldValues;
  const create = async (...issues: object[]) =>
    (
      await kit.asOwner.call<{
        createIssuesFromClientReport: {
          issues: { id: string; fields: Value[] }[];
        };
      }>(CreateIssues, { id, issues })
    ).createIssuesFromClientReport.issues;
  const count = async () =>
    (
      await kit.asOwner.call<{ issues: { nodes: object[] } }>(Issues, {
        id: kit.project.id,
      })
    ).issues.nodes.length;
  return { ...form, id: id as string, suggested, create, count };
}

describe("the values suggested from a request", () => {
  test("are its answers, hidden and host-sent ones too", async () => {
    const { suggested, fields, fieldRed } = await world();
    expect(await suggested()).toMatchObject([
      {
        issueTypes: [],
        value: { fieldId: fields.team.id, optionIds: [fieldRed] },
      },
      { value: { fieldId: fields.seats.id, number: 12 } },
      {
        value: {
          fieldId: fields.since.id,
          date: "2026-01-02T00:00:00.000Z",
        },
      },
      { value: { fieldId: fields.plan.id, text: "pro" } },
    ]);
  });

  test("carry the field's types and drop an archived field", async () => {
    const { kit, suggested, fields } = await world();
    const projectId = kit.project.id;
    await kit.asOwner.call(UpdateField, {
      id: fields.seats.id,
      projectId,
      input: { types: ["bug"] },
    });
    await kit.asOwner.call(ArchiveField, { id: fields.plan.id, projectId });
    const found = await suggested();
    expect(found.map((one) => [one.value.fieldId, one.issueTypes])).toEqual([
      [fields.team.id, []],
      [fields.seats.id, ["bug"]],
      [fields.since.id, []],
    ]);
  });

  test("are not read by a viewer, nor from another organisation", async () => {
    const { kit, id } = await world();
    const viewer = await memberWith(
      kit.kit,
      kit.organisation.id,
      kit.owner.token,
      "viewer",
    );
    const asViewer = kit.kit.client(viewer.token, {
      organisation: kit.organisation.id,
    });
    expect(codeOf(await asViewer.attempt(Suggested, { id }))).toBe(
      "auth.errors.forbidden",
    );
    const other = await sendingKit();
    expect(codeOf(await other.kit.asOwner.attempt(Suggested, { id }))).toBe(
      "intake.errors.not-found",
    );
  });

  test("cost under the limit with the request's whole detail", () => {
    const detail = FormAnswers.replace(
      "clientReport(id: $id) {",
      `clientReport(id: $id) {
        suggestedFieldValues { issueTypes value { ${shown} } }`,
    );
    const total = computeOperationCost({ schema, document: parse(detail) });
    expect(total).toBeLessThanOrEqual(5_000);
  });
});

describe("the field values of the issues made from a request", () => {
  test("are stored on each, and recorded at its creation", async () => {
    const { kit, create, fields, fieldRed } = await world();
    const [made] = await create({
      title: "With values",
      fields: [
        { fieldId: fields.team.id, value: { optionIds: [fieldRed] } },
        { fieldId: fields.seats.id, value: { number: 3 } },
      ],
    });
    expect(made?.fields).toMatchObject([
      { fieldId: fields.team.id, optionIds: [fieldRed] },
      { fieldId: fields.seats.id, number: 3 },
    ]);
    const { activity } = await kit.asOwner.call<{
      activity: { nodes: { verb: string; changes: { field: string }[] }[] };
    }>(Created, { issueId: made?.id });
    const created = activity.nodes.find((one) => one.verb === "created");
    expect(created?.changes.map((change) => change.field)).toContain(
      `fields.${fields.seats.id}`,
    );
  });

  test("are none when none are sent", async () => {
    const { create, suggested } = await world();
    const [made] = await create({ title: "Bare" });
    expect(made?.fields).toEqual([]);
    expect(await suggested()).toHaveLength(4);
  });

  test("refused at its path, nothing is created", async () => {
    const { kit, id, fields, fieldRed, count } = await world();
    await kit.asOwner.call(UpdateField, {
      id: fields.seats.id,
      projectId: kit.project.id,
      input: { types: ["bug"] },
    });
    const team = { fieldId: fields.team.id, value: { optionIds: [fieldRed] } };
    const seats = { fieldId: fields.seats.id, value: { number: 3 } };
    const gone = { fieldId: "0".repeat(24), value: { text: "x" } };
    const cases = [
      [[team, gone], "issues.1.fields.1"],
      [[{ ...seats, value: { text: "x" } }], "issues.1.fields.0"],
      [[team, team], "issues.1.fields"],
      // A task, and the field is for bugs only.
      [[team, seats], "issues.1.fields.1"],
    ] as const;
    for (const [values, path] of cases) {
      const refused = await kit.asOwner.attempt(CreateIssues, {
        id,
        issues: [
          { title: "Fine" },
          { title: "Refused", type: "task", fields: values },
        ],
      });
      expect(codeOf(refused)).toBe("validation.errors.invalid-input");
      expect(refused.errors?.[0]?.extensions?.["fields"]).toMatchObject([
        { path },
      ]);
    }
    expect(await count()).toBe(0);
    expect((await reportOf(kit, id)).state).toBe("new");
  });
});
