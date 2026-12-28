import type {
  GraphqlExecutor,
  OpenGraphqlResponse,
  PlainGraphqlError,
} from "@softistx/ai-graphql/open";
import { graphqlExecutor } from "@softistx/alxia-graphql";
import type { Viewer } from "../core/auth/viewer";
import { apiErrors } from "../core/shared/errors";
import { mutationMarker } from "../http/mutation-marker";
import { schema } from "../http/schema";
import { WRITE_SCOPE } from "./mcp.clavix";

// What the tool context of a call carries: the caller, the request as the
// resolvers must see it (its organisation set) and the client address.
export interface McpRunContext {
  viewer: Viewer;
  scopes: readonly string[];
  request: Request;
  ip: string | undefined;
}

// Builds the server context a resolver reads: what /graphql's context option
// gives, for this viewer and request (src/http/graphql-context.ts).
export type McpContextOf = (
  request: Request,
  viewer: Viewer,
  ip: string | undefined,
) => Record<string, unknown>;

// Runs a checked operation in process, as the caller, over the same schema and
// error plugin as /graphql (the browser-only plugins stay out). A mutation also
// needs `mcp:write` here: `visibleFor` only trims what the schema tool shows.
export function mcpExecutor(
  contextOf: McpContextOf,
): GraphqlExecutor<McpRunContext> {
  const execute = graphqlExecutor<unknown>({
    schema,
    plugins: [mutationMarker, apiErrors],
  });
  return async ({ source, operationName, variables, operation }, tool) => {
    const { viewer, scopes, request, ip } = tool.context;
    if (operation === "mutation" && !scopes.includes(WRITE_SCOPE)) {
      return {
        errors: [
          {
            message: "This token cannot write: it needs the mcp:write scope.",
            extensions: { code: "insufficient_scope" },
          },
        ],
      };
    }
    const context = { ...contextOf(request, viewer, ip), viewer, request, ip };
    const { data, errors } = await execute(
      { query: source, operationName, variables },
      context as never,
      { signal: tool.signal },
    );
    const result: OpenGraphqlResponse = {
      ...(data !== undefined && { data }),
      ...(errors && { errors: [...errors] as PlainGraphqlError[] }),
    };
    return result;
  };
}
