import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { workflowLoaders } from "./workflow.data-loader";
import type { WorkflowMongo } from "./workflow.service";

describe("workflowLoaders", () => {
  test("reads the workflows of several projects at once, grouped", async () => {
    const [one, two, none] = [new ObjectId(), new ObjectId(), new ObjectId()];
    const rows = [
      { type: null, projectId: two },
      { type: null, projectId: one },
      { type: "bug", projectId: two },
    ];
    let reads = 0;
    const mongo = {
      db: {
        workflows: {
          findMany: async () => {
            reads++;
            return rows;
          },
        },
      },
    } as unknown as WorkflowMongo;
    const { byProject } = workflowLoaders(async () => mongo);
    const found = await Promise.all(
      [one, two, none].map((id) => byProject.load(id.toHexString())),
    );
    expect(found.map((list) => list.map((w) => w.type))).toEqual([
      [null],
      [null, "bug"],
      [],
    ]);
    expect(reads).toBe(1);
  });
});
