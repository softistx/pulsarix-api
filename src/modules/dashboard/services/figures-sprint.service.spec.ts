import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { DAY, setup } from "~/dashboard";

const Query = `query { dashboard { projects {
  project { key } late toTriage sprint { name issues issuesDone }
} } }`;

const Late = `query($projectId: ID!) {
  issues(projectId: $projectId, filter: { late: true }) { nodes { id } }
}`;

interface Data {
  dashboard: {
    projects: {
      project: { key: string };
      late: number;
      toTriage: number | null;
      sprint: { name: string; issues: number; issuesDone: number } | null;
    }[];
  };
}

describe("dashboard project overview", () => {
  test("the running sprint, and late opens the same number of issues", async () => {
    const t = await setup();
    const a = await t.project("AAA");
    await t.project("BBB");
    const sprint = await t.mongo.db.sprints.create({
      projectId: new ObjectId(a.id),
      number: 1,
      name: "Sprint 1",
      state: "active",
    } as never);
    const past = new Date(t.startOfToday.getTime() - DAY);
    const planned = { sprintId: sprint._id, dueDate: past };
    const open = await a.issues("todo", 2, () => planned);
    await a.issues("done", 1, () => planned);

    const { dashboard } = await t.asOwner.call<Data>(Query);
    const [first, second] = dashboard.projects;
    expect(first).toMatchObject({
      late: 2,
      toTriage: 0,
      sprint: { name: "Sprint 1", issues: 3, issuesDone: 1 },
    });
    expect(second?.sprint).toBeNull();
    const list = await t.asOwner.call<{ issues: { nodes: { id: string }[] } }>(
      Late,
      { projectId: a.id },
    );
    expect(list.issues.nodes.map((n) => n.id).sort()).toEqual(open.sort());
  });
});
