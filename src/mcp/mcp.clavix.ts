import type { ClavixPrincipal } from "@softistx/alxia-clavix";
import { clavix } from "@softistx/alxia-clavix";
import { clavixEnv } from "@softistx/alxia-clavix/env";
import { protectedResource } from "@softistx/janus-oauth";
import { clavixViewerOf, type MachineReader } from "../config/clavix";
import type { Auth } from "../core/auth";
import type { Viewer } from "../core/auth/viewer";

// The ONE place where /mcp meets Clavix: what it assumes about Clavix is here
// and in the constants below, so the identity session can confirm or correct it
// in one file.
//
// - issuer: `CLAVIX_ISSUER` (https://pulsarix.clavixid.com), the one /graphql trusts;
// - resource (and the token's `aud`): `CLAVIX_MCP_RESOURCE`, else
//   `<CLAVIX_API_ORIGIN>/mcp` (https://pulsarix.softistx.com/mcp), registered at
//   Clavix apart from the /graphql resource: a token for one is refused on the other;
// - scopes `mcp:read` and `mcp:write` (`mcp:write` implies reading);
// - a plain Bearer token, no DPoP (a token bound to a key is refused);
// - the RFC 9728 document at `/.well-known/oauth-protected-resource/mcp`, built
//   by `protectedResource()` of `@softistx/janus-oauth`;
// - the principal is the token's `sub`, mapped to the account as /graphql does.
export const MCP_SCOPES = ["mcp:read", "mcp:write"] as const;
export const [READ_SCOPE, WRITE_SCOPE] = MCP_SCOPES;
export const MCP_PATH = "/mcp";
export const METADATA_PATHS = [
  "/.well-known/oauth-protected-resource/mcp",
] as const;

// Who an accepted request stands for, and what its token may do.
export interface McpCaller {
  viewer: Viewer;
  scopes: readonly string[];
}

// The RFC 9728 document and challenges of the MCP resource.
export type McpResource = Pick<
  ReturnType<typeof protectedResource>,
  "metadata" | "challenge" | "challengeHeader" | "insufficientScope"
>;

// How /mcp reads its caller: a caller, or the response that refuses the request
// (401 with the challenge, 503 while Clavix's keys or the account store cannot
// be reached). A spec gives its own.
export interface McpAuth {
  resource: McpResource;
  authenticate(request: Request): Promise<McpCaller | Response>;
}

const bearerOf = (request: Request) => {
  const match = /^Bearer\s+(\S+)$/i.exec(
    request.headers.get("authorization") ?? "",
  );
  return match?.[1] ?? null;
};

const unavailable = () =>
  new Response(
    JSON.stringify({ error: "unavailable", message: "Retry shortly." }),
    {
      status: 503,
      headers: { "content-type": "application/json", "retry-after": "5" },
    },
  );

// `mcp:write` implies reading: ai-mcp wants the read scope itself for a read tool.
export const scopesOf = (held: readonly string[]) =>
  held.includes(WRITE_SCOPE) ? [...new Set([READ_SCOPE, ...held])] : held;

export function clavixMcp(
  auth: Pick<Auth, "accounts">,
  reader?: () => MachineReader,
): McpAuth {
  const settings = clavixEnv({ resource: true });
  const resourceUrl =
    Bun.env["CLAVIX_MCP_RESOURCE"] ?? `${settings.origin}${MCP_PATH}`;
  const resource = protectedResource({
    resource: resourceUrl,
    issuer: settings.issuer,
    scopes: [...MCP_SCOPES],
  });
  const verifier = clavix({
    issuers: [settings.issuer],
    audience: resourceUrl,
  });
  const viewerOf = clavixViewerOf(auth, reader);
  return {
    resource,
    async authenticate(request) {
      const token = bearerOf(request);
      if (token === null) return resource.challenge();
      const result = await verifier.verify(token);
      if (!result.ok) {
        return result.reason === "keys_unavailable"
          ? unavailable()
          : resource.challenge({ error: "invalid_token" });
      }
      const { claims } = result;
      // `verify` reads the signature and the claims only, never the key binding:
      // a token bound to a DPoP key must not pass as a plain Bearer.
      if (claims["cnf"] !== undefined) {
        return resource.challenge({ error: "invalid_token" });
      }
      const issuer = String(claims.iss ?? settings.issuer);
      const subject = String(claims.sub ?? "");
      const clientId = String(claims["client_id"] ?? "");
      const principal: ClavixPrincipal = {
        subject,
        tenant: verifier.tenantOf(issuer) ?? "",
        issuer,
        // The library's own rule: a machine token's `sub` is its client id.
        kind: subject === clientId ? "machine" : "user",
        clientId,
        scopes: String(claims["scope"] ?? "")
          .split(" ")
          .filter(Boolean),
        roles: [],
        claims,
      };
      const scopes = scopesOf(principal.scopes);
      if (!scopes.includes(READ_SCOPE)) {
        return resource.insufficientScope([...MCP_SCOPES]);
      }
      const viewer = await viewerOf(principal);
      if (viewer === null)
        return resource.challenge({ error: "invalid_token" });
      return { viewer, scopes };
    },
  };
}
