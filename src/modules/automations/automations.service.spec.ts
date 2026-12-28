import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { authApp, memberWith, ownerWithOrganisation } from "~/auth";
import { CreateField } from "~/fields";
import { codeOf } from "~/http";
import { setup as base } from "~/notifications";
import {
  Archive,
  CreateLabel,
  Create as CreateProject,
  CreateStatus,
  DeleteLabel,
} from "~/projects";
import { tenancy } from "../../config/db";
import { AUTOMATION_ACTOR } from "../../core/shared/actors";
import { type EngineDeps, runAutomations } from "./automations.engine";
import { type AutomationJob, useAutomationQueue } from "./automations.matcher";
import { automationRuns, RUN_TTL } from "./automations.model";

const kit = authApp();

const rule = `id name enabled
  trigger { kind fromStatusId toStatusId field }
  conditions { kind operator types priorities labelIds }
  actions { kind memberId priority dueInDays addLabelIds removeLabelIds
    statusId body memberIds customValue { fieldId kind text optionIds } }`;
const CreateRule = `mutation($input: CreateAutomationRuleInput!) {
  createAutomationRule(input: $input) { ${rule} }
}`;
const UpdateRule = `mutation($id: ID!, $input: UpdateAutomationRuleInput!, $projectId: ID!) {
  updateAutomationRule(id: $id, input: $input, projectId: $projectId) { ${rule} }
}`;
const DeleteRule = `mutation($id: ID!, $projectId: ID!) {
  deleteAutomationRule(id: $id, projectId: $projectId)
}`;
const Rules = `query($key: String!) { project(key: $key) { automationRules { id name } } }`;
const Runs = `query($ruleId: ID!, $projectId: ID!, $first: Int, $after: String) {
  automationRuns(ruleId: $ruleId, projectId: $projectId, first: $first, after: $after) {
    nodes { issueKey outcome error steps { action outcome errorCode } }
    endCursor hasNextPage
  }
}`;
const Issue = `query($key: String!) { issue(key: $key) {
  priority dueDate assigneeId statusId labelIds
  fields { fieldId text }
} }`;
const Update = `mutation($id: ID!, $input: UpdateIssueInput!, $projectId: ID!) {
  updateIssue(id: $id, input: $input, projectId: $projectId) { id }
}`;
const Move = `mutation($id: ID!, $statusId: ID!, $projectId: ID!) {
  moveIssue(id: $id, statusId: $statusId, projectId: $projectId) { id }
}`;
const SetFields = `mutation($id: ID!, $projectId: ID!, $values: [IssueFieldValueInput!]!) {
  setIssueFields(issueId: $id, values: $values, projectId: $projectId) { id }
}`;
const Comments = `query($issueId: ID!) { comments(issueId: $issueId) { nodes { body } } }`;

interface Run {
  issueKey: string;
  outcome: string;
  error: string | null;
  steps: { action: string; outcome: string; errorCode: string | null }[];
}
interface Issue {
  priority: string;
  dueDate: string | null;
  assigneeId: string | null;
  statusId: string;
  labelIds: string[];
  fields: { fieldId: string; text: string | null }[];
}

const jobs: AutomationJob[] = [];
let restore = () => {};
beforeEach(() => {
  jobs.length = 0;
  restore = useAutomationQueue({
    add: async (job) => {
      jobs.push(job);
    },
    get: async () => undefined,
    retry: async () => {},
  });
});
afterEach(() => restore());

const deps: EngineDeps = {
  suspended: async () => false,
  mongo: (organisationId) => tenancy.databaseOf(organisationId),
  timeZone: async () => "UTC",
  isMember: async (organisationId, accountId) =>
    (await kit.auth.membership.roleOf(organisationId, accountId)) !== null,
  now: () => new Date("2026-03-09T12:00:00Z"),
};

async function setup() {
  const t = await base(kit);
  const projectId = t.project.id;
  const { asOwner } = t;
  const { project } = await asOwner.call<{
    project: { statuses: { id: string }[] };
  }>(`query { project(key: "ABC") { statuses { id } } }`);
  const statuses = project.statuses.map((s) => s.id);
  const label = async (name: string, of = projectId) =>
    (
      await asOwner.call<{ createLabel: { id: string } }>(CreateLabel, {
        input: { projectId: of, name, colour: "#336699" },
      })
    ).createLabel.id;
  const input = (name: string, more: object) => ({
    projectId,
    name,
    trigger: { issueCreated: true },
    actions: [{ setField: { priority: "high" } }],
    ...more,
  });
  const add = async (name: string, more: object = {}) =>
    (
      await asOwner.call<{
        createAutomationRule: { id: string } & Record<string, unknown>;
      }>(CreateRule, { input: input(name, more) })
    ).createAutomationRule;
  const refused = async (name: string, more: object = {}) =>
    codeOf(await asOwner.attempt(CreateRule, { input: input(name, more) }));
  // Runs every job enqueued so far, as the worker would.
  const drain = async () => {
    for (const job of jobs.splice(0)) await runAutomations(deps, job);
  };
  const runs = async (ruleId: string, more: object = {}) =>
    (
      await asOwner.call<{
        automationRuns: {
          nodes: Run[];
          endCursor: string | null;
          hasNextPage: boolean;
        };
      }>(Runs, { ruleId, projectId, ...more })
    ).automationRuns;
  const read = async (key: string) =>
    (await asOwner.call<{ issue: Issue }>(Issue, { key })).issue;
  const update = (id: string, change: object) =>
    asOwner.call(Update, { id, input: change, projectId });
  const move = (id: string, statusId: string) =>
    asOwner.call(Move, { id, statusId, projectId });
  const comments = async (issueId: string) =>
    (
      await asOwner.call<{ comments: { nodes: { body: string }[] } }>(
        Comments,
        { issueId },
      )
    ).comments.nodes.map((c) => c.body);
  return {
    ...t,
    projectId,
    statuses,
    label,
    add,
    refused,
    drain,
    runs,
    read,
    update,
    move,
    comments,
  };
}

const done = (action: string) => ({
  action,
  outcome: "done",
  errorCode: null,
});

describe("automation rules", () => {
  test("every action runs as the automation actor, and is logged", async () => {
    const t = await setup();
    const tag = await t.label("Urgent");
    const { createCustomField: field } = await t.asOwner.call<{
      createCustomField: { id: string };
    }>(CreateField, {
      input: { projectId: t.projectId, name: "Team", kind: "text" },
    });
    const target = t.statuses[2] as string;
    const made = await t.add("All", {
      actions: [
        { assign: { memberId: t.ada.id } },
        { setField: { priority: "urgent" } },
        { setField: { dueInDays: 3 } },
        { setField: { addLabelIds: [tag] } },
        {
          setField: { custom: { fieldId: field.id, value: { text: "ops" } } },
        },
        { move: { statusId: target } },
        { comment: { body: "Triaged." } },
        { notify: { memberIds: [t.bob.id] } },
      ],
    });
    const { id, key } = await t.issue();
    await t.drain();
    expect(await t.read(key)).toMatchObject({
      assigneeId: t.ada.id,
      priority: "urgent",
      dueDate: expect.stringContaining("2026-03-12"),
      statusId: target,
      labelIds: [tag],
      fields: [{ fieldId: field.id, text: "ops" }],
    });
    expect(await t.comments(id)).toEqual(["Triaged."]);
    const inbox = await t.inbox(t.bob.token);
    expect(inbox).toMatchObject([
      { kind: "automation", actorId: AUTOMATION_ACTOR },
    ]);
    const [run] = (await t.runs(made.id)).nodes;
    expect(run).toMatchObject({ issueKey: key, outcome: "done", error: null });
    expect(run?.steps.map((s) => s.outcome)).toEqual(Array(8).fill("done"));
    // What the rule changed set off nothing.
    expect(jobs).toEqual([]);
  });

  test("a status trigger, narrowed, and a field trigger", async () => {
    const t = await setup();
    const [first, second, third] = t.statuses as [string, string, string];
    const moved = await t.add("Moved", {
      trigger: {
        statusChanged: { fromStatusId: first, toStatusId: second },
      },
      actions: [{ comment: { body: "moved" } }],
    });
    const estimated = await t.add("Estimated", {
      trigger: { fieldChanged: { field: "priority" } },
      actions: [{ comment: { body: "priority" } }],
    });
    const { id } = await t.issue();
    await t.move(id, third);
    await t.drain();
    expect(await t.comments(id)).toEqual([]);
    await t.move(id, first);
    await t.move(id, second);
    await t.update(id, { priority: "low" });
    await t.drain();
    expect(await t.comments(id)).toEqual(["moved", "priority"]);
    // A trigger that does not match logs nothing.
    expect((await t.runs(moved.id)).nodes).toHaveLength(1);
    expect((await t.runs(estimated.id)).nodes).toHaveLength(1);
  });

  test("conditions: is, isNot and anyOf; all must hold", async () => {
    const t = await setup();
    const a = await t.label("A");
    const b = await t.label("B");
    const comment = (body: string) => [{ comment: { body } }];
    const is = await t.add("is", {
      trigger: { fieldChanged: { field: "title" } },
      conditions: [{ priority: { operator: "is", values: ["high"] } }],
      actions: comment("is"),
    });
    await t.add("isNot", {
      trigger: { fieldChanged: { field: "title" } },
      conditions: [{ label: { operator: "isNot", values: [a] } }],
      actions: comment("isNot"),
    });
    await t.add("anyOf", {
      trigger: { fieldChanged: { field: "title" } },
      conditions: [
        { label: { operator: "anyOf", values: [a, b] } },
        { type: { operator: "anyOf", values: ["task", "bug"] } },
      ],
      actions: comment("anyOf"),
    });
    const { id } = await t.issue();
    await t.update(id, { labelIds: [a], priority: "low" });
    await t.update(id, { title: "Renamed" });
    await t.drain();
    expect(await t.comments(id)).toEqual(["anyOf"]);
    expect((await t.runs(is.id)).nodes).toMatchObject([
      { outcome: "skipped", steps: [] },
    ]);
  });

  test("a custom field trigger; assign nobody and remove a label", async () => {
    const t = await setup();
    const tag = await t.label("Done with");
    const { createCustomField: field } = await t.asOwner.call<{
      createCustomField: { id: string };
    }>(CreateField, {
      input: { projectId: t.projectId, name: "Env", kind: "text" },
    });
    const made = await t.add("Clear", {
      trigger: { fieldChanged: { field: `fields.${field.id}` } },
      actions: [
        { assign: { memberId: null } },
        { setField: { removeLabelIds: [tag] } },
      ],
    });
    const { id, key } = await t.issue();
    await t.update(id, { assigneeId: t.ada.id, labelIds: [tag] });
    await t.asOwner.call(SetFields, {
      id,
      projectId: t.projectId,
      values: [{ fieldId: field.id, value: { text: "prod" } }],
    });
    await t.drain();
    expect(await t.read(key)).toMatchObject({
      assigneeId: null,
      labelIds: [],
    });
    expect((await t.runs(made.id)).nodes).toMatchObject([{ outcome: "done" }]);
  });

  test("a failed action is logged and the others still run", async () => {
    const t = await setup();
    const tag = await t.label("Gone");
    const made = await t.add("Half", {
      actions: [
        { setField: { addLabelIds: [tag] } },
        { setField: { priority: "high" } },
      ],
    });
    await t.asOwner.call(DeleteLabel, { id: tag, projectId: t.projectId });
    const { key } = await t.issue();
    await t.drain();
    expect((await t.read(key)).priority).toBe("high");
    expect((await t.runs(made.id)).nodes).toMatchObject([
      {
        outcome: "failed",
        error: "automations.errors.invalid-rule",
        steps: [
          {
            action: "setField",
            outcome: "failed",
            errorCode: "automations.errors.invalid-rule",
          },
          done("setField"),
        ],
      },
    ]);
  });

  test("two rules that would set each other off do not loop", async () => {
    const t = await setup();
    const priority = await t.add("Priority", {
      trigger: { fieldChanged: { field: "assigneeId" } },
      actions: [{ setField: { priority: "high" } }],
    });
    const assign = await t.add("Assign", {
      trigger: { fieldChanged: { field: "priority" } },
      actions: [{ assign: { memberId: t.bob.id } }],
    });
    const { id, key } = await t.issue();
    await t.update(id, { assigneeId: t.ada.id });
    await t.drain();
    expect(jobs).toEqual([]);
    expect(await t.read(key)).toMatchObject({
      priority: "high",
      assigneeId: t.ada.id,
    });
    expect((await t.runs(priority.id)).nodes).toHaveLength(1);
    expect((await t.runs(assign.id)).nodes).toHaveLength(0);
  });

  test("a retried job repeats no step", async () => {
    const t = await setup();
    const made = await t.add("Once", {
      actions: [{ comment: { body: "once" } }, { comment: { body: "twice" } }],
    });
    const { id } = await t.issue();
    const [job] = jobs as [AutomationJob];
    await runAutomations(deps, job);
    await runAutomations(deps, job);
    expect(await t.comments(id)).toEqual(["once", "twice"]);
    // As a crash after the first step would leave it.
    const mongo = (await tenancy.databaseOf(t.organisation.id)).as(
      AUTOMATION_ACTOR,
    ) as never as {
      db: {
        automationRuns: {
          findFirst(filter: object): Promise<{
            _id: ObjectId;
            steps: object[];
          }>;
          update(id: ObjectId, patch: object): Promise<unknown>;
        };
      };
    };
    const run = await mongo.db.automationRuns.findFirst({
      ruleId: new ObjectId(made.id),
    });
    await mongo.db.automationRuns.update(run._id, {
      outcome: null,
      steps: run.steps.slice(0, 1),
    });
    await runAutomations(deps, job);
    expect(await t.comments(id)).toEqual(["once", "twice", "twice"]);
    expect((await t.runs(made.id)).nodes).toHaveLength(1);
  });

  test("nothing is enqueued without an enabled rule of the kind", async () => {
    const t = await setup();
    await t.issue();
    const off = await t.add("Off", { enabled: false });
    await t.add("Other", { trigger: { statusChanged: {} } });
    await t.issue();
    expect(jobs).toEqual([]);
    await t.asOwner.call(UpdateRule, {
      id: off.id,
      projectId: t.projectId,
      input: { enabled: true },
    });
    const { key } = await t.issue();
    expect(jobs).toHaveLength(1);
    // Disabled again before the job runs: it does not run.
    await t.asOwner.call(UpdateRule, {
      id: off.id,
      projectId: t.projectId,
      input: { enabled: false },
    });
    await t.drain();
    expect((await t.read(key)).priority).toBe("none");
    expect((await t.runs(off.id)).nodes).toEqual([]);
  });

  test("an archived project refuses writes and runs nothing", async () => {
    const t = await setup();
    const made = await t.add("Kept");
    const { key } = await t.issue();
    await t.asOwner.call(Archive, { id: t.projectId });
    await t.drain();
    expect((await t.read(key)).priority).toBe("none");
    expect((await t.runs(made.id)).nodes).toEqual([]);
    expect(await t.refused("New")).toBe("issues.errors.project-archived");
    expect(
      codeOf(
        await t.asOwner.attempt(DeleteRule, {
          id: made.id,
          projectId: t.projectId,
        }),
      ),
    ).toBe("issues.errors.project-archived");
  });

  test("ids of another project or organisation are refused", async () => {
    const t = await setup();
    const { createProject: other } = await t.asOwner.call<{
      createProject: { id: string };
    }>(CreateProject, { input: { key: "BET", name: "Beta" } });
    const { createStatus: status } = await t.asOwner.call<{
      createStatus: { id: string };
    }>(CreateStatus, {
      input: {
        projectId: other.id,
        name: "Elsewhere",
        category: "todo",
        colour: "#336699",
      },
    });
    const label = await t.label("Elsewhere", other.id);
    const { createCustomField: field } = await t.asOwner.call<{
      createCustomField: { id: string };
    }>(CreateField, {
      input: { projectId: other.id, name: "Far", kind: "text" },
    });
    const stranger = (await ownerWithOrganisation(kit)).owner.id;
    const cases: object[] = [
      { actions: [{ move: { statusId: status.id } }] },
      { actions: [{ assign: { memberId: stranger } }] },
      { actions: [{ notify: { memberIds: [stranger] } }] },
      { actions: [{ setField: { addLabelIds: [label] } }] },
      {
        actions: [
          { setField: { custom: { fieldId: field.id, value: { text: "x" } } } },
        ],
      },
      { trigger: { statusChanged: { toStatusId: status.id } } },
      { trigger: { fieldChanged: { field: `fields.${field.id}` } } },
      { trigger: { fieldChanged: { field: "rank" } } },
      { conditions: [{ label: { operator: "is", values: [label] } }] },
      {
        conditions: [{ priority: { operator: "is", values: ["low", "high"] } }],
      },
    ];
    const codes: (string | undefined)[] = [];
    for (const more of cases) codes.push(await t.refused("Bad", more));
    expect(codes).toEqual(cases.map(() => "automations.errors.invalid-rule"));
  });

  test("names are unique, 50 rules and 10 actions at most", async () => {
    const t = await setup();
    await t.add("Équipe");
    expect(await t.refused("equipe")).toBe("automations.errors.name-taken");
    const action = { setField: { priority: "low" } };
    expect(await t.refused("Many", { actions: Array(11).fill(action) })).toBe(
      "validation.errors.invalid-input",
    );
    expect(await t.refused("None", { actions: [] })).toBe(
      "validation.errors.invalid-input",
    );
    for (let i = 1; i < 50; i++) await t.add(`r${i}`);
    expect(await t.refused("one more")).toBe("automations.errors.too-many");
  }, 60_000);

  test("writing needs project:manage, reading project:read", async () => {
    const t = await setup();
    const made = await t.add("Mine");
    const viewer = await memberWith(
      kit,
      t.organisation.id,
      t.owner.token,
      "viewer",
    );
    const as = t.as(viewer.token);
    const denied = await as.attempt(CreateRule, {
      input: {
        projectId: t.projectId,
        name: "No",
        trigger: { issueCreated: true },
        actions: [{ setField: { priority: "low" } }],
      },
    });
    expect(codeOf(denied)).toBe("auth.errors.forbidden");
    expect(await as.call(Rules, { key: "ABC" })).toMatchObject({
      project: { automationRules: [{ id: made.id }] },
    });
    await as.call(Runs, { ruleId: made.id, projectId: t.projectId });
  });

  test("runs page newest first, and go with their rule", async () => {
    const t = await setup();
    const made = await t.add("Paged");
    const keys = [(await t.issue()).key, (await t.issue()).key];
    await t.drain();
    const page = await t.runs(made.id, { first: 1 });
    expect(page.nodes[0]?.issueKey).toBe(keys[1]);
    expect(page.hasNextPage).toBe(true);
    const next = await t.runs(made.id, { first: 1, after: page.endCursor });
    expect(next.nodes[0]?.issueKey).toBe(keys[0]);
    expect(next.hasNextPage).toBe(false);
    await t.asOwner.call(DeleteRule, { id: made.id, projectId: t.projectId });
    const mongo = (await tenancy.databaseOf(t.organisation.id)) as never as {
      db: { automationRuns: { count(filter: object): Promise<number> } };
    };
    expect(await mongo.db.automationRuns.count({})).toBe(0);
  });

  test("runs are kept 30 days", () => {
    expect(RUN_TTL).toBe(2_592_000);
    expect(automationRuns.indexes).toContainEqual({
      key: { at: 1 },
      expireAfterSeconds: RUN_TTL,
      name: "automationRuns_ttl",
    });
  });
});
