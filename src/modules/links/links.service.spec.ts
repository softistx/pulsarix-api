import { describe, expect, test } from "bun:test";
import { codeOf } from "~/http";
import { Create, Delete, Move, withProject } from "~/issues";

const ADD = `mutation($issueId: ID!, $input: AddIssueLinkInput!) {
  addIssueLink(issueId: $issueId, input: $input) { id direction issue { id key } }
}`;
const REMOVE = `mutation($id: ID!) { removeIssueLink(id: $id) }`;
const READ = `query($key: String!) {
  issue(key: $key) { blocked links { id direction issue { key } } }
}`;
const ACTIVITY = `query($issueId: ID) {
  activity(issueId: $issueId) { nodes { verb changes { field from to } } }
}`;

interface Read {
  issue: {
    blocked: boolean;
    links: { id: string; direction: string; issue: { key: string } }[];
  };
}

async function pair() {
  const fixture = await withProject();
  const first = await fixture.make("First");
  const second = await fixture.make("Second");
  const read = async (key: string) =>
    (await fixture.asOwner.call<Read>(READ, { key })).issue;
  const link = (kind: string) =>
    fixture.asOwner.call<{ addIssueLink: { id: string; direction: string } }>(
      ADD,
      { issueId: first.id, input: { kind, targetId: second.id } },
    );
  return { ...fixture, first, second, read, link };
}

describe("issue links", () => {
  test("a link reads in both directions, once stored", async () => {
    const { first, second, read, link } = await pair();
    const added = await link("blocks");
    expect(added.addIssueLink.direction).toBe("blocks");
    expect((await read(first.key)).links).toEqual([
      {
        id: added.addIssueLink.id,
        direction: "blocks",
        issue: { key: second.key },
      },
    ]);
    expect((await read(second.key)).links).toEqual([
      {
        id: added.addIssueLink.id,
        direction: "blockedBy",
        issue: { key: first.key },
      },
    ]);
  });

  test("duplicates read as duplicates and duplicatedBy, relatesTo the same from both", async () => {
    const { first, second, read, link } = await pair();
    await link("duplicates");
    expect((await read(first.key)).links[0]?.direction).toBe("duplicates");
    expect((await read(second.key)).links[0]?.direction).toBe("duplicatedBy");
    const other = await pair();
    await other.link("relatesTo");
    const [one, two] = [other.first.key, other.second.key];
    expect((await other.read(one)).links[0]?.direction).toBe("relatesTo");
    expect((await other.read(two)).links[0]?.direction).toBe("relatesTo");
  });

  test("an issue is blocked until its blocker is done", async () => {
    const { first, second, read, link, asOwner, project, done } = await pair();
    await link("blocks");
    expect((await read(second.key)).blocked).toBe(true);
    expect((await read(first.key)).blocked).toBe(false);
    await asOwner.call(Move, {
      id: first.id,
      statusId: done,
      projectId: project.id,
    });
    expect((await read(second.key)).blocked).toBe(false);
  });

  test("a second identical link is refused, and so is the reverse of relatesTo", async () => {
    const { first, second, link, asOwner } = await pair();
    await link("blocks");
    const again = await asOwner.attempt(ADD, {
      issueId: first.id,
      input: { kind: "blocks", targetId: second.id },
    });
    expect(codeOf(again)).toBe("issues.errors.link-exists");
    await link("relatesTo");
    const reverse = await asOwner.attempt(ADD, {
      issueId: second.id,
      input: { kind: "relatesTo", targetId: first.id },
    });
    expect(codeOf(reverse)).toBe("issues.errors.link-exists");
  });

  test("an issue cannot be linked to itself", async () => {
    const { first, asOwner } = await pair();
    const failure = await asOwner.attempt(ADD, {
      issueId: first.id,
      input: { kind: "blocks", targetId: first.id },
    });
    expect(codeOf(failure)).toBe("issues.errors.link-self");
  });

  test("a link reaches an issue of another project", async () => {
    const { first, read, asOwner } = await pair();
    const other = await asOwner.call<{ createProject: { id: string } }>(
      `mutation { createProject(input: { key: "ZZZ", name: "Zed" }) { id } }`,
    );
    const far = await asOwner.call<{
      createIssue: { id: string; key: string };
    }>(Create, { input: { projectId: other.createProject.id, title: "Far" } });
    await asOwner.call(ADD, {
      issueId: first.id,
      input: { kind: "relatesTo", targetId: far.createIssue.id },
    });
    expect((await read(first.key)).links[0]?.issue.key).toBe(
      far.createIssue.key,
    );
  });

  test("removing a link clears both sides, and an unknown link is refused", async () => {
    const { first, second, read, link, asOwner } = await pair();
    const { addIssueLink } = await link("blocks");
    await asOwner.call(REMOVE, { id: addIssueLink.id });
    expect((await read(first.key)).links).toEqual([]);
    expect((await read(second.key)).blocked).toBe(false);
    const gone = await asOwner.attempt(REMOVE, { id: addIssueLink.id });
    expect(codeOf(gone)).toBe("issues.errors.link-not-found");
  });

  test("deleting an issue removes its links", async () => {
    const { first, second, read, link, asOwner, project } = await pair();
    await link("blocks");
    await asOwner.call(Delete, { id: first.id, projectId: project.id });
    const after = await read(second.key);
    expect(after.links).toEqual([]);
    expect(after.blocked).toBe(false);
  });

  test("both issues carry the change in their activity", async () => {
    const { first, second, link, asOwner } = await pair();
    await link("blocks");
    for (const [issue, text] of [
      [first, `blocks ${second.key}`],
      [second, `blockedBy ${first.key}`],
    ] as const) {
      const { activity } = await asOwner.call<{
        activity: {
          nodes: { changes: { field: string; to: string | null }[] }[];
        };
      }>(ACTIVITY, { issueId: issue.id });
      const changes = activity.nodes.flatMap((node) => node.changes);
      expect(changes).toContainEqual(
        expect.objectContaining({ field: "links", to: text }),
      );
    }
  });
});
