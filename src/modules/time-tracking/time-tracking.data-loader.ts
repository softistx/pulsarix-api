import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import type { TimeTotals } from "./time-tracking.rules";
import { subtrees } from "./time-tracking.search";
import type { TimeTrackingMongo } from "./time-tracking.service";

export interface TimeReader {
  mongo: TimeTrackingMongo;
  viewerId: string;
}

// The time of each issue of a page, in a few reads for all of them. `readerOf`
// runs the read guard (once per batch) and answers null when the viewer reads
// no time (no permission, or the organisation does not track it).
export function timeTrackingLoaders(
  readerOf: () => Promise<TimeReader | null>,
) {
  return {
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
