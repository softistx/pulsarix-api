import { describe, expect, test } from "bun:test";
import { Read, required, setup } from "~/conditions";
import { codeOf } from "~/http";
import { tenancy } from "../../config/db";
import type { WorkflowMongo } from "./workflow.service";

interface Flow {
  transitions: {
    conditions: { kind: string }[];
    effects: { kind: string }[];
  }[];
}

describe("the governing transition", () => {
  test("is the exact one over the one from any status", async () => {
    const t = await setup();
    await t.set({
      transitions: [
        { to: t.done, conditions: [required("assigneeId")] },
        { from: t.backlog, to: t.done, conditions: [required("dueDate")] },
      ],
    });
    const exact = await t.make("A", { assigneeId: t.owner.id });
    expect(await t.blocked(exact.key, t.done)).toEqual(["requiredField"]);
    const refused = await t.move(exact.id, t.done);
    expect(refused.errors?.[0]?.message).toContain("due date");
    const other = await t.make("B", {
      statusId: t.todo,
      assigneeId: t.owner.id,
    });
    expect((await t.move(other.id, t.done)).errors).toBeUndefined();
  });
});

describe("setting conditions and effects", () => {
  test("names the path that does not hold", async () => {
    const t = await setup();
    const refusedAt = async (more: object) => {
      const refused = await t.set({
        transitions: [{ to: t.done, ...more }],
      });
      expect(codeOf(refused)).toBe("workflow.errors.invalid");
      return refused.errors?.[0]?.extensions?.field;
    };
    expect(await refusedAt({ conditions: [required("nothing")] })).toBe(
      "transitions.0.conditions.0.requiredField.field",
    );
    expect(await refusedAt({ conditions: [{ childrenDone: false }] })).toBe(
      "transitions.0.conditions.0.childrenDone",
    );
    expect(
      await refusedAt({
        effects: [
          { comment: { body: "ok" } },
          { assign: { memberId: "nobody" } },
        ],
      }),
    ).toBe("transitions.0.effects.1.assign.memberId");
  });

  test("a workflow stored without them still reads and moves", async () => {
    const t = await setup();
    await t.set({ transitions: [{ to: t.done }] });
    const database = await tenancy.databaseOf(t.organisation.id);
    const { db } = database as unknown as WorkflowMongo;
    await db.workflows.raw.updateMany(
      {},
      {
        $unset: {
          "transitions.$[].conditions": "",
          "transitions.$[].effects": "",
        },
      },
    );
    const { project } = await t.asOwner.call<{
      project: { workflows: Flow[] };
    }>(Read, { key: t.project.key });
    expect(project.workflows[0]?.transitions).toMatchObject([
      { conditions: [], effects: [] },
    ]);
    const issue = await t.make("A");
    expect(await t.blocked(issue.key, t.done)).toEqual([]);
    expect((await t.move(issue.id, t.done)).errors).toBeUndefined();
  });
});
