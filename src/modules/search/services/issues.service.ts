import { wordsFilter } from "../../../core/shared/search-words";
import { type IssueDocument, splitIssueKey } from "../../issues/public";
import { issueKeyOf, ranked, type SearchMongo } from "../search.utils";

// Issues by relevance: an exact key first, then the ones whose title or key
// holds every word, then the ones that need the description too. An old key
// (`OLD-12`, its project since renamed) resolves through the project's
// `previousKeys`, as a link does.
export async function searchIssues(
  mongo: SearchMongo,
  query: string,
  first: number,
): Promise<IssueDocument[]> {
  const key = issueKeyOf(query);
  const exact = key ? await exactIssue(mongo, key) : undefined;
  const containing = async (fields: readonly string[], limit: number) => {
    const filter = wordsFilter(query, fields);
    if (filter === null) return [];
    return mongo.db.issues.findMany({
      filter: filter as never,
      sort: { updatedAt: -1 } as never,
      limit,
    });
  };
  return ranked(
    first,
    {
      title: (limit) => containing(["title", "key"], limit),
      anywhere: (limit) => containing(["title", "key", "description"], limit),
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
