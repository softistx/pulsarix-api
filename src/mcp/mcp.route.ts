import { graphqlOpenTools } from "@softistx/ai-graphql/open";
import { mcpServer } from "@softistx/ai-mcp/server";
import * as validation from "@softistx/graphql-validation";
import { schema } from "../http/schema";
import type { Media } from "../modules/attachments/public";
import {
  type McpAuth,
  METADATA_PATHS,
  READ_SCOPE,
  WRITE_SCOPE,
} from "./mcp.clavix";
import {
  type McpContextOf,
  type McpRunContext,
  mcpExecutor,
} from "./mcp.executor";
import { instructions } from "./mcp.instructions";
import { mcpExclusions, mcpVisibleFor } from "./mcp.policy";
import { reportFileTool } from "./mcp.report-file";

// The largest body /mcp reads: an MCP call is a few kilobytes.
export const MCP_BODY_LIMIT = 256 * 1024;

// The header /graphql reads the organisation from; a hosted connector cannot
// set headers, so /mcp also takes `?organization=<id>` on its URL.
const ORGANIZATION_HEADER = "x-organization-id";

function refusal(status: number, error: string, message: string) {
  return new Response(JSON.stringify({ error, message }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

// The request as the resolvers read it: the organisation of the URL put in the
// header the tenancy layer reads, when the client sent none.
export function withOrganisation(request: Request): Request {
  if (request.headers.has(ORGANIZATION_HEADER)) return request;
  const id = new URL(request.url).searchParams.get("organization");
  if (!id) return request;
  const headers = new Headers(request.headers);
  headers.set(ORGANIZATION_HEADER, id);
  // Only the headers are read for the organisation scope; the body was not consumed here.
  return new Request(request.url, { method: "GET", headers });
}

// The handler of `POST /mcp`: the server of the three generic GraphQL tools.
// Its `gate` runs before the body is read, in this order: no `Origin` header
// (403: a browser page is never given a credential); a Clavix access token for
// this resource (401 + `WWW-Authenticate: Bearer resource_metadata=…`, 503
// while Clavix or the account store cannot answer); the scopes (`mcp:read` for
// a read tool, `mcp:write` for `graphql_mutate`, 403 `insufficient_scope`).
export function mcpEndpoint(deps: {
  mcp: McpAuth;
  contextOf: McpContextOf;
  media?: Media | undefined;
}) {
  const { all } = graphqlOpenTools<McpRunContext>({
    schema,
    validation,
    execute: mcpExecutor(deps.contextOf),
    exclude: [...mcpExclusions],
    visibleFor: mcpVisibleFor,
  });
  const server = mcpServer<McpRunContext, string | undefined>({
    // `report_file` needs the file store: without S3_* it is not listed.
    tools: [
      ...all,
      ...(deps.media
        ? [reportFileTool({ media: deps.media, contextOf: deps.contextOf })]
        : []),
    ],
    name: "pulsarix",
    version: "1.0.0",
    instructions,
    allowConfirmTools: true,
    maxBodyBytes: MCP_BODY_LIMIT,
    gate: async (request, ip) => {
      if (request.headers.has("origin")) {
        return refusal(
          403,
          "forbidden-origin",
          "Requests with an Origin header are refused.",
        );
      }
      const caller = await deps.mcp.authenticate(request);
      if (caller instanceof Response) return caller;
      return {
        context: {
          viewer: caller.viewer,
          scopes: caller.scopes,
          request: withOrganisation(request),
          ip,
        },
        scopes: caller.scopes,
        limitKey: caller.viewer.id,
      };
    },
    scopes: {
      read: READ_SCOPE,
      write: WRITE_SCOPE,
      refuse: (missing) => deps.mcp.resource.insufficientScope(missing),
    },
  });
  return (request: Request, ip: string | undefined) =>
    server.fetch(request, { extra: ip });
}

export { METADATA_PATHS };
