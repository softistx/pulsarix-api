import { describe, expect, test } from "bun:test";
import { codeOf } from "~/http";
import { world } from "~/requests";

const List = `query($filter: ClientReportFilter, $after: String) {
  clientReports(filter: $filter, sort: oldest, first: 2, after: $after) {
    nodes { id } endCursor
  }
  clientReportCounts { toHandle new }
}`;
const Bulk = `mutation($ids: [ID!]!, $reason: String!) {
  declineClientReports(ids: $ids, reason: $reason)
}`;
const Undo = `mutation($id: ID!, $projectId: ID!) {
  undoClientReportDecision(id: $id, projectId: $projectId) { state declineReason }
}`;

type Listed = {
  clientReports: { nodes: { id: string }[]; endCursor: string | null };
  clientReportCounts: { toHandle: number; new: number };
};

async function queued() {
  const w = await world();
  const ids = [await w.file("ada"), await w.file("ada"), await w.file("ada")];
  const call = <T>(query: string, variables: Record<string, unknown>) =>
    w.kit.asOwner.call<T>(query, variables);
  return { w, ids, call };
}

describe("the requests queue", () => {
  test("lists what to handle oldest first, across pages", async () => {
    const { ids, call } = await queued();
    const filter = { toHandle: true };
    const head = await call<Listed>(List, { filter });
    const tail = await call<Listed>(List, {
      filter,
      after: head.clientReports.endCursor,
    });
    const seen = [...head.clientReports.nodes, ...tail.clientReports.nodes];
    expect(seen.map((n) => n.id)).toEqual(ids);
    expect(head.clientReportCounts).toEqual({ toHandle: 3, new: 3 });
  });

  test("declines several, all or nothing, then takes one back", async () => {
    const { w, ids, call } = await queued();
    const refused = await w.kit.asOwner.attempt(Bulk, {
      ids: [ids[0], "0".repeat(24)],
      reason: "Spam",
    });
    expect(codeOf(refused)).toBe("validation.errors.invalid-input");
    const done = await call<{ declineClientReports: string[] }>(Bulk, {
      ids,
      reason: "Spam",
    });
    expect(done.declineClientReports).toEqual(ids);

    const first = await w.mongo.db.clientReports.findFirst({});
    const undone = await call<{
      undoClientReportDecision: { state: string; declineReason: null };
    }>(Undo, { id: ids[0], projectId: first?.projectId.toHexString() });
    expect(undone.undoClientReportDecision).toEqual({
      state: "new",
      declineReason: null,
    });
  });
});
