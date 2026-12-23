import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { authApp } from "~/auth";
import { ByKey, Delete, withProject } from "~/issues";
import { setup } from "~/notifications";
import { tenancy } from "../../../config/db";

const deletingKit = authApp();

const ACTIVITY_QUERY = `query($issueId: ID) {
  activity(issueId: $issueId) { nodes { verb changes { field from to } } }
}`;

interface Row {
  verb: string;
  changes: { field: string; from: string | null; to: string | null }[];
}

// The write commands on the collections a detached child touches, as the
// server's profiler sees them. The notices' later hand-over is not counted.
async function writesDuring(
  db: ReturnType<typeof dbOf>,
  work: () => Promise<unknown>,
) {
  await db.command({
    profile: 1,
    filter: {
      $or: [
        { op: { $in: ["insert", "update", "remove"] } },
        { "command.findAndModify": { $exists: true } },
      ],
    },
  });
  await work();
  await db.command({ profile: 0, filter: "unset" });
  const seen = await db.collection("system.profile").find().toArray();
  const count = (name: string, ops: string[]) =>
    seen.filter(
      (e) => e["ns"] === `${db.databaseName}.${name}` && ops.includes(e["op"]),
    ).length;
  return {
    issues: count("issues", ["update", "command", "remove"]),
    activities: count("activities", ["insert"]),
    notifications: count("notifications", ["insert"]),
  };
}

// A Task with `size` children ada watches: every third one a Sub-task, the
// rest Stories (a mix only older data holds, so it is written directly).
async function family(size: number) {
  const kit = await setup(deletingKit);
  const mongo = await tenancy.databaseOf(kit.organisation.id);
  const { issues, activities, notifications } = mongo.db;
  const parent = await kit.issue("Parent");
  const ids: string[] = [];
  for (let i = 0; i < size; i++) {
    ids.push((await kit.issue(`Child ${i}`)).id);
  }
  const parentId = (await issues.getById(parent.id))._id;
  for (const [i, id] of ids.entries()) {
    const { _id } = await issues.getById(id);
    const type = i % 3 === 0 ? "subTask" : "story";
    const watcherIds = [kit.ada.id];
    await issues.raw.updateOne(
      { _id },
      { $set: { parentId, type, watcherIds } },
    );
  }
  const before = await Promise.all(ids.map((id) => issues.getById(id)));
  const remove = () =>
    kit.asOwner.call(Delete, { id: parent.id, projectId: kit.project.id });
  return {
    ...kit,
    parent,
    before,
    remove,
    db: dbOf(mongo),
    issues,
    activities,
    notifications,
  };
}

describe("deleting a parent of many children", () => {
  test("detaches each one, with its own version, activity row and notice", async () => {
    const t = await family(30);
    await t.remove();
    for (const [i, child] of t.before.entries()) {
      const type = i % 3 === 0 ? "task" : "story";
      const now = await t.issues.getById(child.id);
      expect(now).toMatchObject({
        parentId: null,
        type,
        version: child.version + 1,
        updatedBy: t.owner.id,
      });
      expect(now.updatedAt.getTime()).toBeGreaterThan(
        child.updatedAt.getTime(),
      );
      const rows = await t.activities.findMany({
        filter: { issueId: child._id, verb: "updated" },
      });
      expect(rows.map((row) => row.actorId)).toEqual([t.owner.id]);
      expect(rows[0]?.changes.map((c) => c.field)).toEqual(
        type === "task" ? ["type", "parentId"] : ["parentId"],
      );
      const told = await t.notifications.findMany({
        filter: { activityId: rows[0]?._id as never },
      });
      expect(told.map((row) => [row.recipientId, row.kind])).toEqual([
        [t.ada.id, "watchedChange"],
      ]);
    }
  }, 60_000);

  test("writes the same number of commands for 3 children and for 30", async () => {
    const few = await family(3);
    const many = await family(30);
    const small = await writesDuring(few.db, few.remove);
    const large = await writesDuring(many.db, many.remove);
    expect(large).toEqual(small);
    expect(large).toEqual({ issues: 3, activities: 2, notifications: 1 });
  }, 60_000);
});

describe("deleting an issue with Sub-tasks", () => {
  for (const type of ["story", "task", "bug"] as const) {
    test(`deleting a ${type} turns its Sub-tasks into Tasks with no parent, one activity row each`, async () => {
      const { make, asOwner } = await withProject();
      const parent = await make("P", { type });
      const one = await make("One", { type: "subTask", parentId: parent.id });
      const two = await make("Two", { type: "subTask", parentId: parent.id });
      const other = await make("Other", { type: "task" });
      await asOwner.call(Delete, { id: parent.id });
      for (const sub of [one, two]) {
        const read = await asOwner.call<{
          issue: { type: string; parentId: string | null };
        }>(ByKey, { key: sub.key });
        expect(read.issue).toMatchObject({ type: "task", parentId: null });
        const { activity } = await asOwner.call<{
          activity: { nodes: Row[] };
        }>(ACTIVITY_QUERY, { issueId: sub.id });
        const updates = activity.nodes.filter((n) => n.verb === "updated");
        expect(updates).toHaveLength(1);
        expect(updates[0]?.changes).toEqual(
          expect.arrayContaining([
            { field: "type", from: "subTask", to: "task" },
            { field: "parentId", from: parent.id, to: null },
          ]),
        );
      }
      const untouched = await asOwner.call<{ issue: { type: string } }>(ByKey, {
        key: other.key,
      });
      expect(untouched.issue.type).toBe("task");
    });
  }

  test("deleting an Epic only clears its children's parent", async () => {
    const { make, asOwner } = await withProject();
    const epic = await make("E", { type: "epic" });
    const story = await make("S", { type: "story", parentId: epic.id });
    await asOwner.call(Delete, { id: epic.id });
    const read = await asOwner.call<{
      issue: { type: string; parentId: string | null };
    }>(ByKey, { key: story.key });
    expect(read.issue).toMatchObject({ type: "story", parentId: null });
  });

  test("a Sub-task's deletion leaves its parent alone", async () => {
    const { make, asOwner } = await withProject();
    const task = await make("T");
    const sub = await make("Sub", { type: "subTask", parentId: task.id });
    await asOwner.call(Delete, { id: sub.id });
    const read = await asOwner.call<{ issue: { type: string } }>(ByKey, {
      key: task.key,
    });
    expect(read.issue.type).toBe("task");
  });
});
