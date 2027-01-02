import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import type { MemberView } from "../../core/members/members.service";
import type { TimeTrackingMongo } from "./services";
import type { TimeTotals } from "./time-tracking.rules";
import { subtrees } from "./time-tracking.search";

export interface TimeReader {
  mongo: TimeTrackingMongo;
  viewerId: string;
}

// The time of each issue of a page, in a few reads for all of them. `readerOf`
// runs the read guard (once per batch) and answers null when the viewer reads
// no time (no permission, or the organisation does not track it). `membersOf`
// runs the members' guard and lists them, once per batch.
export function timeTrackingLoaders(
  readerOf: () => Promise<TimeReader | null>,
  membersOf: () => Promise<MemberView[]>,
) {
  return {
    // A member by account id; null for who is no longer one.
    members: new DataLoader<string, MemberView | null>(async (ids) => {
      const byId = new Map((await membersOf()).map((one) => [one.id, one]));
      return ids.map((id) => byId.get(id) ?? null);
    }),
    totals: new DataLoader<string, TimeTotals | null>(async (ids) => {
      const reader = await readerOf();
      if (!reader) return ids.map(() => null);
      const { mongo, viewerId } = reader;
      const trees = await subtrees(
        mongo,
        ids.map((id) => toObjectId(id)),
      );
      const entries = await mongo.db.timeEntries.findMany({
        filter: {
          issueId: {
            $in: [...new Set(trees.flat())].map((id) => toObjectId(id)),
          },
        },
      });
      return ids.map((id, index) => {
        const tree = new Set(trees[index]);
        const totals = { ownSeconds: 0, totalSeconds: 0, mySeconds: 0 };
        for (const entry of entries) {
          const issueId = entry.issueId.toHexString();
          if (!tree.has(issueId)) continue;
          totals.totalSeconds += entry.durationSeconds;
          if (issueId !== id) continue;
          totals.ownSeconds += entry.durationSeconds;
          if (entry.accountId === viewerId) {
            totals.mySeconds += entry.durationSeconds;
          }
        }
        return totals;
      });
    }),
  };
}
