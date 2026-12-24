import { describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import {
  type Comment,
  comment,
  Edit,
  List,
  type Listing,
  setup,
} from "~/comments";
import { codeOf } from "~/http";

const kit = authApp();

type Client = Awaited<ReturnType<typeof setup>>["asMember"];
const edit = async (
  client: Client,
  id: string,
  input: Record<string, unknown>,
) =>
  (await client.call<{ editComment: Comment }>(Edit, { id, input }))
    .editComment;

describe("the format of a comment", () => {
  test("plain unless the writer says markdown, and kept in the list", async () => {
    const { asMember, issue } = await setup(kit);
    const plain = await comment(asMember, issue.id, "**a**");
    const rich = await comment(asMember, issue.id, "**b**", {
      format: "markdown",
    });
    expect(plain.format).toBe("plain");
    expect(rich).toMatchObject({ body: "**b**", format: "markdown" });
    const listed = await asMember.call<Listing>(List, { issueId: issue.id });
    expect(listed.comments.nodes.map((node) => node.format)).toEqual([
      "plain",
      "markdown",
    ]);
  });

  test("an edit changes it with a new body only", async () => {
    const { asMember, issue } = await setup(kit);
    const added = await comment(asMember, issue.id, "one");
    const rich = await edit(asMember, added.id, {
      body: "**two**",
      format: "markdown",
    });
    expect(rich.format).toBe("markdown");
    const kept = await edit(asMember, added.id, { body: "**three**" });
    expect(kept.format).toBe("markdown");
    const same = await edit(asMember, added.id, {
      body: " **three** ",
      format: "plain",
    });
    expect(same).toMatchObject({ format: "markdown", editedAt: kept.editedAt });
    const flag = await edit(asMember, added.id, {
      public: true,
      format: "plain",
    });
    expect(flag).toMatchObject({ public: true, format: "markdown" });
    const alone = await asMember.attempt(Edit, {
      id: added.id,
      input: { format: "plain" },
    });
    expect(codeOf(alone)).toBe("validation.errors.invalid-input");
  });
});
