import { describe, expect, test } from "bun:test";
import { Accept, Comments, world } from "~/thread";

const Counts = `query($projectId: ID!) {
  issues(projectId: $projectId) { nodes { id commentCount } }
}`;

describe("the comment count of an issue with a request", () => {
  test("counts the reporter's messages as `comments` lists them", async () => {
    const w = await world();
    const id = await w.host.file("u1");
    const { acceptClientReport } = await w.kit.asOwner.call<{
      acceptClientReport: { issueId: string };
    }>(Accept, { id });
    const { issueId } = acceptClientReport;
    await w.say("u1", id, "first");
    await w.say("u1", id, "second");
    await w.comment(issueId, "from the team", true);

    const listed = await w.kit.asOwner.call<{
      comments: { nodes: { source: string }[] };
    }>(Comments, { issueId });
    const { issues } = await w.kit.asOwner.call<{
      issues: { nodes: { id: string; commentCount: number }[] };
    }>(Counts, { projectId: w.kit.project.id });
    expect(listed.comments.nodes).toHaveLength(3);
    expect(issues.nodes.find((n) => n.id === issueId)?.commentCount).toBe(3);
  });
});
