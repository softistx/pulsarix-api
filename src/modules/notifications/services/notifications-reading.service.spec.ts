import { describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import { codeOf } from "~/http";
import {
  AddComment,
  Count,
  List,
  type Listed,
  MarkRead,
  mention,
  rowsOf,
  setup,
} from "~/notifications";

const kit = authApp();

describe("notifications", () => {
  test("reading: unread filter, paging, marking some or all, and only one's own", async () => {
    const { owner, asOwner, as, issue, ada, bob, inbox } = await setup(kit);
    const created = await issue();
    for (const n of [1, 2, 3]) {
      await asOwner.call(AddComment, {
        issueId: created.id,
        input: { body: `${n} ${mention(ada.id)}` },
      });
    }
    await asOwner.call(AddComment, {
      issueId: created.id,
      input: { body: mention(bob.id) },
    });
    const asAda = as(ada.token);

    const page = await asAda.call<Listed>(List, { first: 2 });
    expect(rowsOf(page)).toHaveLength(2);
    expect(page.notices.pageInfo.hasNextPage).toBe(true);
    const rest = await asAda.call<Listed>(List, {
      first: 2,
      after: page.notices.pageInfo.endCursor,
    });
    expect(rowsOf(rest)).toHaveLength(1);
    expect(rest.notices.pageInfo.hasNextPage).toBe(false);

    const [first] = rowsOf(page);
    const [bobs] = await inbox(bob.token);
    // Marking one's own, and Bob's id (ignored), leaves two unread.
    const one = await asAda.call<{ markNoticesRead: number }>(MarkRead, {
      ids: [first?.id, bobs?.id],
    });
    expect(one.markNoticesRead).toBe(1);
    expect((await inbox(ada.token, true)).map((row) => row.id)).not.toContain(
      first?.id,
    );
    expect(await inbox(bob.token, true)).toHaveLength(1);

    // An empty list marks nothing; no list marks every unread one.
    const none = await asAda.call<{ markNoticesRead: number }>(MarkRead, {
      ids: [],
    });
    expect(none.markNoticesRead).toBe(0);
    const all = await asAda.call<{ markNoticesRead: number }>(MarkRead);
    expect(all.markNoticesRead).toBe(2);
    expect(await inbox(ada.token, true)).toEqual([]);
    expect(await inbox(ada.token)).toHaveLength(3);
    // Read ones keep their time.
    expect((await inbox(ada.token))[0]?.readAt).not.toBeNull();
    expect(await inbox(owner.token)).toEqual([]);
  });

  test("a bad page size or id is a validation error; an anonymous caller is refused", async () => {
    const { as, ada } = await setup(kit);
    expect(codeOf(await as(ada.token).attempt(List, { first: 0 }))).toBe(
      "validation.errors.invalid-input",
    );
    expect(
      codeOf(await as(ada.token).attempt(MarkRead, { ids: ["nope"] })),
    ).toBe("validation.errors.invalid-input");
    expect(codeOf(await kit.client(null).attempt(Count))).toBe(
      "auth.errors.unauthenticated",
    );
  });

  test("a member sees nothing of another organisation's notifications", async () => {
    const one = await setup(kit);
    const two = await setup(kit);
    const created = await one.issue();
    await one.asOwner.call(AddComment, {
      issueId: created.id,
      input: { body: mention(one.ada.id) },
    });
    expect(await one.inbox(one.ada.token)).toHaveLength(1);
    expect(await two.inbox(two.ada.token)).toEqual([]);
  });
});
