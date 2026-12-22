import { describe, expect, test } from "bun:test";
import { codeOf } from "~/http";
import { List, type Listing, withProject } from "~/issues";
import { Reorder } from "~/projects";

type Sort = { field: string; direction?: "asc" | "desc" };

async function fixture() {
  const t = await withProject();
  const page = (sort: Sort, after: string | null = null) =>
    t.asOwner.attempt<Listing>(List, {
      projectId: t.project.id,
      sort,
      first: 2,
      after,
    });
  // Every title, two issues a page.
  const walk = async (sort: Sort) => {
    const titles: string[] = [];
    let after: string | null = null;
    do {
      const { data } = await page(sort, after);
      if (!data) throw new Error("page refused");
      titles.push(...data.issues.nodes.map((node) => node.title));
      after = data.issues.endCursor;
    } while (after);
    return titles;
  };
  return { ...t, page, walk };
}

describe("sorting by status", () => {
  test("follows the project's status order across pages", async () => {
    const t = await fixture();
    await t.make("done 1", { statusId: t.done });
    await t.make("todo 1", { statusId: t.todo });
    await t.make("backlog", { statusId: t.backlog });
    await t.make("todo 2", { statusId: t.todo });
    await t.make("done 2", { statusId: t.done });
    const asc = ["backlog", "todo 1", "todo 2", "done 1", "done 2"];

    expect(await t.walk({ field: "status" })).toEqual(asc);
    expect(await t.walk({ field: "status", direction: "desc" })).toEqual(
      [...asc].reverse(),
    );
  });

  test("a cursor of another status order is refused", async () => {
    const t = await fixture();
    for (const title of ["a", "b", "c"]) await t.make(title);
    const { data } = await t.page({ field: "status" });
    const ids = t.project.statuses.map((status) => status.id);
    await t.asOwner.call(Reorder, {
      projectId: t.project.id,
      ids: [...ids].reverse(),
    });

    const refused = await t.page(
      { field: "status" },
      data?.issues.endCursor ?? null,
    );

    expect(codeOf(refused)).toBe("validation.errors.invalid-input");
  });
});

describe("sorting by assignee", () => {
  test("unassigned first ascending and last descending, across pages", async () => {
    const t = await fixture();
    await t.make("none 1");
    await t.make("mine 1", { assigneeId: t.owner.id });
    await t.make("none 2");
    await t.make("mine 2", { assigneeId: t.owner.id });
    await t.make("none 3");
    const asc = ["none 1", "none 2", "none 3", "mine 1", "mine 2"];

    expect(await t.walk({ field: "assignee" })).toEqual(asc);
    expect(await t.walk({ field: "assignee", direction: "desc" })).toEqual(
      [...asc].reverse(),
    );
  });
});
