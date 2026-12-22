import { describe, expect, test } from "bun:test";
import { failure, required, setup } from "~/conditions";
import { codeOf } from "~/http";
import { ByKey, type Issue, Update } from "~/issues";

const Activity = `query($issueId: ID) {
  activity(issueId: $issueId) { nodes { verb changes { field } } }
}`;

interface Journal {
  activity: { nodes: { verb: string; changes: { field: string }[] }[] };
}

async function fixture() {
  const t = await setup();
  const issue = await t.make("Before");
  const update = (input: Record<string, unknown>, id = issue.id) =>
    t.asOwner.attempt(Update, { id, input, projectId: t.projectId });
  const stored = async () =>
    (await t.asOwner.call<{ issue: Issue }>(ByKey, { key: issue.key })).issue;
  const journal = async () =>
    (await t.asOwner.call<Journal>(Activity, { issueId: issue.id })).activity
      .nodes;
  return { ...t, issue, update, stored, journal };
}

describe("updating the status with the fields", () => {
  test("one write and one `moved` activity, at the end of the column", async () => {
    const t = await fixture();
    const first = await t.make("Already there", { statusId: t.done });
    await t.update({ statusId: t.done, title: "After" });

    const after = await t.stored();
    expect(after).toMatchObject({ statusId: t.done, title: "After" });
    expect(after.rank > first.rank).toBe(true);
    const [latest, ...older] = await t.journal();
    expect(latest?.verb).toBe("moved");
    expect(latest?.changes.map((c) => c.field).sort()).toEqual([
      "rank",
      "statusId",
      "title",
    ]);
    expect(older.map((row) => row.verb)).toEqual(["created"]);
  });

  test("a refused transition leaves every field as it was", async () => {
    const t = await fixture();
    await t.guard(t.done, required("description"));

    const refused = await t.update({ statusId: t.done, title: "After" });

    expect(codeOf(refused)).toBe(failure);
    expect(await t.stored()).toMatchObject({
      statusId: t.issue.statusId,
      rank: t.issue.rank,
      title: "Before",
    });
    expect(await t.journal()).toHaveLength(1);
  });

  test("a condition reads the fields written with the status", async () => {
    const t = await fixture();
    await t.guard(t.done, required("description"));

    await t.update({ statusId: t.done, description: "Why" });

    expect((await t.stored()).statusId).toBe(t.done);
  });

  test("a refused field leaves the status as it was", async () => {
    const t = await fixture();

    const refused = await t.update({
      statusId: t.done,
      assigneeId: "nobody",
    });

    expect(codeOf(refused)).toBe("validation.errors.invalid-input");
    expect((await t.stored()).statusId).toBe(t.issue.statusId);
  });

  test("null and another project's status are refused", async () => {
    const t = await fixture();
    for (const statusId of [null, "000000000000000000000000"]) {
      const refused = await t.update({ statusId, title: "After" });
      expect(codeOf(refused)).toBe("validation.errors.invalid-input");
    }
    expect((await t.stored()).title).toBe("Before");
  });

  test("the status the issue has moves nothing", async () => {
    const t = await fixture();
    await t.make("Below");

    await t.update({ statusId: t.issue.statusId, title: "After" });

    expect((await t.stored()).rank).toBe(t.issue.rank);
    expect((await t.journal())[0]?.verb).toBe("updated");
  });
});
