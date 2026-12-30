import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import type { ObjectId } from "mongodb";
import type { AttachmentsMongo } from "./attachments.service";

// The per-request loaders of the attachments module. A count is what
// `issueAttachments` lists for the issue (its own files and its comments'),
// from one grouped read; null for every issue when `mongoOf` answers null (a
// viewer without `attachment:read`). Not cached: a file added in the same
// request is counted.
export function attachmentsLoaders(
  mongoOf: () => Promise<AttachmentsMongo | null>,
) {
  return {
    count: new DataLoader<string, number | null>(
      async (issueIds) => {
        const mongo = await mongoOf();
        if (!mongo) return issueIds.map(() => null);
        const rows = await mongo.db.attachments.raw
          .aggregate<{ _id: ObjectId; count: number }>([
            {
              $match: {
                issueId: { $in: issueIds.map((id) => toObjectId(id)) },
              },
            },
            { $group: { _id: "$issueId", count: { $sum: 1 } } },
          ])
          .toArray();
        const found = new Map(
          rows.map((row) => [row._id.toHexString(), row.count]),
        );
        return issueIds.map((id) => found.get(id) ?? 0);
      },
      { cache: false },
    ),
  };
}
