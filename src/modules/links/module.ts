import { defineModule } from "@softistx/alxia-modules";
import { toObjectId } from "@softistx/mongo";
import { registerIssueRemoval } from "../issues/public";
import linksTypeDefs from "./links.graphqls" with { type: "text" };
import { issueLinks } from "./links.model";
import { linksResolvers } from "./links.resolver";
import type { LinksMongo } from "./links.service";

// A deleted issue takes its links with it, from either side (inside the
// deleting transaction, whose handle also holds the links).
registerIssueRemoval(async (mongo, issueId) => {
  const id = toObjectId(issueId);
  const { issueLinks } = (mongo as unknown as LinksMongo).db;
  await issueLinks.hardDeleteMany({ fromId: id });
  await issueLinks.hardDeleteMany({ toId: id });
});

// The links between issues: blocks, duplicates and relates to. It owns no
// permission: reading follows `issue:read`, writing `issue:write`.
export const linksModule = defineModule({
  name: "links",
  dependsOn: ["access", "organisations", "projects", "issues"],
  collections: { issueLinks },
  typeDefs: [linksTypeDefs],
  resolvers: linksResolvers as never,
});
