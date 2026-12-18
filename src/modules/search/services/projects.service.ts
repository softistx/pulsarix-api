import { wordsFilter } from "../../../core/shared/search-words";
import type { ProjectDocument } from "../../projects/public";
import { projectKeyOf, ranked, type SearchMongo } from "../search.utils";

// Projects by relevance: the text index (key and name weigh more than the
// description), then a substring of the key or name. A key typed in full that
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
  return ranked(
    first,
    {
      text: (limit) =>
        mongo.db.projects.findMany({
          filter: { $text: { $search: query, $language: "none" } } as never,
          sort: { score: { $meta: "textScore" } } as never,
          limit,
        }),
      contains: (limit) =>
        mongo.db.projects.findMany({
          filter: (wordsFilter(query, ["name", "key"]) ?? {}) as never,
          sort: { updatedAt: -1 } as never,
          limit,
        }),
    },
    renamed ? [renamed] : [],
  );
}
