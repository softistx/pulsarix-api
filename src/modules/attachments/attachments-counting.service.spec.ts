import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  AddComment,
  attach,
  Delete,
  setup,
  startStore,
  stopStore,
} from "~/attachments";
import { pdf } from "~/media";

beforeAll(startStore, 300_000);
afterAll(stopStore, 60_000);

const Count = `query { issue(key: "ABC-1") { attachmentCount } }`;
const Listed = `query($issueId: ID!) { issueAttachments(issueId: $issueId) { id } }`;

describe("Issue.attachmentCount", () => {
  test("is what `issueAttachments` lists: the issue's files and its comments'", async () => {
    const w = await setup();
    const issueId = w.issue.id;
    const count = async () =>
      (await w.asOwner.call<{ issue: { attachmentCount: number } }>(Count))
        .issue.attachmentCount;
    expect(await count()).toBe(0);
    const { addComment } = await w.asOwner.call<{
      addComment: { id: string };
    }>(AddComment, { issueId, input: { body: "see the file" } });
    const own = await attach(w, w.owner.token, "issue", issueId, pdf());
    await attach(w, w.owner.token, "comment", addComment.id, pdf());
    const listed = await w.asOwner.call<{ issueAttachments: unknown[] }>(
      Listed,
      { issueId },
    );
    expect(listed.issueAttachments).toHaveLength(2);
    expect(await count()).toBe(2);
    await w.asOwner.call(Delete, { id: own.id });
    expect(await count()).toBe(1);
  });
});
