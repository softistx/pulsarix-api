import { defineMiddleware } from "@softistx/alxia";
import type { Media } from "../modules/attachments/public";
import { MCP_PATH, type McpAuth, METADATA_PATHS } from "./mcp.clavix";
import type { McpContextOf } from "./mcp.executor";
import { mcpEndpoint } from "./mcp.route";

// POST /mcp and the RFC 9728 document of its resource, beside /graphql. Neither
// reads the app's viewer: /mcp has its own gate (src/mcp/mcp.route.ts), and
// the document is public. Any other method on /mcp is a 405.
export function mcpRoutes(deps: {
  mcp: McpAuth;
  contextOf: McpContextOf;
  media?: Media | undefined;
}) {
  const handle = mcpEndpoint(deps);
  return defineMiddleware<{ ip?: string | undefined }>()(
    async ({ request, ip }, next) => {
      const { pathname } = new URL(request.url);
      if ((METADATA_PATHS as readonly string[]).includes(pathname)) {
        return request.method === "GET" || request.method === "HEAD"
          ? deps.mcp.resource.metadata(request)
          : new Response(null, {
              status: 405,
              headers: { allow: "GET, HEAD" },
            });
      }
      if (pathname !== MCP_PATH) return next();
      return handle(request, ip);
    },
  );
}
