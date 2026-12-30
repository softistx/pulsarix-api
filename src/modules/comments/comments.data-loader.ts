import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import { mergedCounts } from "./comments.sources";
import type { CommentsMongo } from "./comments.types";

// The per-request loaders of the comments module. A count is what `comments`
// lists for the issue, its sources' entries included; null for every issue when
// `mongoOf` answers null (a viewer without `comment:read`). Not cached: a
// comment added in the same request is counted.
export function commentsLoaders(mongoOf: () => Promise<CommentsMongo | null>) {
  return {
    count: new DataLoader<string, number | null>(
      async (issueIds) => {
        const mongo = await mongoOf();
        if (!mongo) return issueIds.map(() => null);
        const found = await mergedCounts(
          mongo,
          issueIds.map((id) => toObjectId(id)),
        );
        return issueIds.map((id) => found.get(id) ?? 0);
      },
      { cache: false },
    ),
  };
}
