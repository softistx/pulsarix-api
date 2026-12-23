import { wordsFilter } from "../../../core/shared/search-words";
import type { ProjectDocument } from "../../projects/public";
import { projectKeyOf, ranked, type SearchMongo } from "../search.utils";

// Projects by relevance: the ones whose name or key holds every word, then the
// ones that need the description too. A key typed in full that
// the project had before a rename finds it first, as a link does. Archived projects are
// found too, as the `archivedAt` they carry says.
export async function searchProjects(
  mongo: SearchMongo,
  query: string,
  first: number,
): Promise<ProjectDocument[]> {
  const key = projectKeyOf(query);
  const renamed = key
    ? await mongo.db.projects.findFirst({ previousKeys: key })
    : undefined;
  const containing = async (fields: readonly string[], limit: number) => {
    const filter = wordsFilter(query, fields);
    if (filter === null) return [];
    return mongo.db.projects.findMany({
      filter: filter as never,
      sort: { updatedAt: -1 } as never,
      limit,
    });
  };
  return ranked(
    first,
    {
      title: (limit) => containing(["name", "key"], limit),
      anywhere: (limit) => containing(["name", "key", "description"], limit),
    },
    renamed ? [renamed] : [],
  );
}
