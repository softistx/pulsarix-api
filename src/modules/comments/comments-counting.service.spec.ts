import { describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import { comment, Delete, List, type Listing, setup } from "~/comments";

const kit = authApp();

const Project = `query { issue(key: "ABC-1") { projectId } }`;
const Another = `mutation($input: CreateIssueInput!) {
  createIssue(input: $input) { id }
}`;
const Counts = `query($projectId: ID!) {
  issues(projectId: $projectId) { nodes { id commentCount } }
}`;

describe("Issue.commentCount", () => {
  test("is what `comments` lists, for each issue of a list", async () => {
    const { asMember, asViewer, issue } = await setup(kit);
    const found = await asViewer.call<{ issue: { projectId: string } }>(
      Project,
    );
    const { projectId } = found.issue;
    const { createIssue: quiet } = await asMember.call<{
      createIssue: { id: string };
    }>(Another, { input: { projectId, title: "Quiet" } });
    const first = await comment(asMember, issue.id, "one");
    await comment(asMember, issue.id, "two");
    await asMember.call(Delete, { id: first.id });

    const { issues } = await asViewer.call<{
      issues: { nodes: { id: string; commentCount: number }[] };
    }>(Counts, { projectId });
    const counts = new Map(issues.nodes.map((n) => [n.id, n.commentCount]));
    const listed = await asViewer.call<Listing>(List, { issueId: issue.id });
    expect(listed.comments.nodes).toHaveLength(1);
    expect(counts.get(issue.id)).toBe(1);
    expect(counts.get(quiet.id)).toBe(0);
  });
});
