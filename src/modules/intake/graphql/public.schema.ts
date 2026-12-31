import { scalarResolvers } from "@softistx/graphql-scalars";
import { createSchema } from "@softistx/graxia";
import type { GraphQLSchema } from "graphql";
import type { PublicContext } from "../resolvers/intake.resolver-support";
import {
  publicLinkMutation,
  publicLinkQuery,
} from "../resolvers/public-link.resolver";
import {
  reporterMutation,
  reporterQuery,
} from "../resolvers/public-reporter.resolver";
import {
  signingMutation,
  signingQuery,
} from "../resolvers/public-signing.resolver";
import {
  trackingMutation,
  trackingQuery,
} from "../resolvers/public-tracking.resolver";
import { publicSDL } from "./public-form.typedefs";

export type { PublicContext } from "../resolvers/intake.resolver-support";
export {
  linkOperations,
  type PersistedId,
  persistedOperations,
  signingOperations,
  trackingOperations,
} from "./public.operations";
export { publicSDL } from "./public-form.typedefs";

// The schema of /public/graphql: a schema of its own, apart from /graphql's.
// Its types are in graphql/public.typedefs.ts, the persisted operations the
// endpoint runs in graphql/public.operations.ts, and the resolvers by caller:
// the widget's reporter (resolvers/public-reporter.resolver.ts) and the tracking page
// (resolvers/public-tracking.resolver.ts).
export function publicSchema(): GraphQLSchema {
  return createSchema<PublicContext>()({
    typeDefs: publicSDL,
    // The endpoint runs graphql-js's `graphql()`, which serves no @defer or
    // @stream: the schema does not declare them.
    incremental: false,
    resolvers: {
      Locale: scalarResolvers["Locale"],
      JSONObject: scalarResolvers["JSONObject"],
      // A message has a sender, an event a kind.
      ThreadItem: {
        __resolveType: (item: object) =>
          "kind" in item ? "RequestEvent" : "RequestMessage",
      },
      Query: {
        ...reporterQuery,
        ...trackingQuery,
        ...publicLinkQuery,
        ...signingQuery,
      },
      Mutation: {
        ...reporterMutation,
        ...trackingMutation,
        ...publicLinkMutation,
        ...signingMutation,
      },
    },
  });
}
