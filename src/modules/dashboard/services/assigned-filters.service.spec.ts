import { describe, expect, test } from "bun:test";
import { DAY, setup } from "~/dashboard";

const Query = `query($first: Int, $after: String, $filter: AssignedFilter) {
  dashboard { assigned(first: $first, after: $after, filter: $filter, sort: due) {
    nodes { projectName issue { id } }
    totalCount endCursor
    counts { overdue today nextSevenDays later noDueDate urgent inProgress }
  } }
}`;

interface Data {
  dashboard: {
    assigned: {
      nodes: { projectName: string; issue: { id: string } }[];
      totalCount: number;
      endCursor: string | null;
      counts: Record<string, number>;
    };
  };
}

async function seeded() {
  const t = await setup();
  const day = t.startOfToday.getTime();
  const a = await t.project("AAA");
  const b = await t.project("BBB");
  const me = t.owner.id;
  const due = [null, day + 30 * DAY, day + 3 * DAY, day + 1000, day - DAY];
  const own = await a.issues("todo", 5, (n) => ({
    assigneeId: me,
    priorityLevel: n === 0 ? 4 : 1,
    dueDate: due[n] === null ? null : new Date(due[n] as number),
  }));
  await b.issues("inProgress", 2, () => ({ assigneeId: me }));
  const read = async (variables: Record<string, unknown>) =>
    (await t.asOwner.call<Data>(Query, variables)).dashboard.assigned;
  return { a, b, own, read };
}

describe("dashboard assigned filters", () => {
  test("sorts by due date, no date last, across pages", async () => {
    const { a, own, read } = await seeded();
    const filter = { projectId: a.id };
    const head = await read({ first: 3, filter });
    const tail = await read({ first: 3, filter, after: head.endCursor });
    const ids = [...head.nodes, ...tail.nodes].map((n) => n.issue.id);
    expect(ids).toEqual([...own].reverse());
    expect(head.counts).toEqual({
      overdue: 1,
      today: 1,
      nextSevenDays: 1,
      later: 1,
      noDueDate: 1,
      urgent: 1,
      inProgress: 0,
    });
  });

  test("narrows by search words, urgent and in progress", async () => {
    const { a, read } = await seeded();
    expect((await read({ filter: { search: "bbb" } })).totalCount).toBe(2);
    expect((await read({ filter: { inProgress: true } })).totalCount).toBe(2);
    const urgent = await read({ filter: { urgent: true, projectId: a.id } });
    expect(urgent.totalCount).toBe(1);
    expect((await read({ filter: { search: "zzzz" } })).totalCount).toBe(0);
  });
});
