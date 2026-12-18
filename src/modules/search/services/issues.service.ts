import { wordsFilter } from "../../../core/shared/search-words";
import { type IssueDocument, splitIssueKey } from "../../issues/public";
import { issueKeyOf, ranked, type SearchMongo } from "../search.utils";

// Issues by relevance: an exact key first, then the text index (title and key
// weigh more than the description), then a substring of the title or key. An
// old key (`OLD-12`, its project since renamed) resolves through the project's
// `previousKeys`, as a link does.
export async function searchIssues(
  mongo: SearchMongo,
  query: string,
  first: number,
): Promise<IssueDocument[]> {
  const key = issueKeyOf(query);
  const exact = key ? await exactIssue(mongo, key) : undefined;
  return ranked(
    first,
    {
      text: (limit) =>
        mongo.db.issues.findMany({
          filter: { $text: { $search: query, $language: "none" } } as never,
          sort: { score: { $meta: "textScore" } } as never,
          limit,
        }),
      contains: (limit) =>
        mongo.db.issues.findMany({
          filter: (wordsFilter(query, ["title", "key"]) ?? {}) as never,
          sort: { updatedAt: -1 } as never,
          limit,
        }),
    },
    exact ? [exact] : [],
  );
}

async function exactIssue(
  mongo: SearchMongo,
  key: string,
): Promise<IssueDocument | undefined> {
  const found = await mongo.db.issues.findFirst({ key });
  if (found) return found;
  const parts = splitIssueKey(key);
  if (parts === null) return undefined;
  const project = await mongo.db.projects.findFirst({
    previousKeys: parts.projectKey,
  });
  return project
    ? mongo.db.issues.findFirst({
        projectId: project._id,
        number: parts.number,
      })
    : undefined;
}
