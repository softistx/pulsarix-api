# Recipe: an alxia GraphQL API behind Clavix over MCP

How to give another alxia GraphQL API a `/mcp` endpoint that an assistant reaches with a Clavix sign-in.

## Packages

`@softistx/ai-core`, `@softistx/ai-mcp` (the server), `@softistx/ai-graphql` (open tools),
`@softistx/janus-oauth` (`protectedResource`), `@softistx/alxia-clavix` (`clavix()` verifier).

## Files (`src/mcp/`)

- `mcp.clavix.ts`: the one adapter to Clavix. Builds `protectedResource({resource, issuer, scopes})` and
  `clavix({issuers: [issuer], audience: resource})`, with DPoP off. `authenticate(request)` returns the
  caller (viewer and scopes) or a Response: no Bearer gives `resource.challenge()` (401), a failed
  verification gives 401 `challenge({error: "invalid_token"})` or 503 when the keys are unavailable, no
  `mcp:read` gives `resource.insufficientScope` (403), an unknown account gives 401.
- `mcp.policy.ts`: the operations to hide (`graphqlOpenTools` `exclude`) and `visibleFor` (no `Mutation.*`
  without `mcp:write`).
- `mcp.executor.ts`: runs documents through `graphqlExecutor` with a context built like `/graphql`'s;
  a mutation without `mcp:write` is refused.
- `mcp.route.ts` / `mcp.routes.ts`: `mcpServer({tools, gate, scopes, instructions, maxBodyBytes})` and the
  middleware: `GET /.well-known/oauth-protected-resource/mcp` serves the metadata, `POST /mcp` the server.
- `mcp.instructions.ts`: a short workflow guide for the assistant.

Mount the routes before the GraphQL plugin, only when MCP is configured.

## What Clavix provisions

- Issuer: the app's Clavix tenant, for example `https://<app>.clavixid.com`.
- Resource: `https://<app host>/mcp`, with scopes `mcp:read` and `mcp:write`.
- Dynamic client registration (DCR) in restricted mode at `<issuer>/register`.
- Nothing is hard-coded: issuer and resource come from environment (`CLAVIX_ISSUER`,
  `CLAVIX_MCP_RESOURCE`).

## Behaviour to follow

1. Metadata at `GET /.well-known/oauth-protected-resource/mcp`, from `protectedResource(...).metadata`.
2. No or bad token: 401 with that object's `challenge()`.
3. Verify with `clavix({issuers, audience})`, plain Bearer (DPoP off on `/mcp`).
4. Read tools need `mcp:read`, write tools `mcp:write` (write implies read); a missing scope is 403
   `insufficient_scope`.
5. The principal is the `sub` of the app's tenant, mapped to the account as `/graphql` does.

## Routing

The public host must send `/mcp` and `/.well-known/oauth-protected-resource*` to the API, ahead of the
UI catch-all (a higher-priority router rule). A BFF in front must not swallow them.

## Specs

- The metadata document and the 401 challenge with the real adapter.
- A fake `McpAuth` with scopes: initialize, tools/list, a read, a refused write with a read-only token,
  a write, hidden operations, the Origin refusal.

## Migrating an existing MCP

For an API whose `/mcp` already uses janus-oauth grants and API keys:

1. Keep API keys working on `/mcp`: the gate tries a key first (`mcp_` or the app's key prefix), then
   falls back to the Clavix Bearer.
2. During a watch period accept both token kinds: janus-oauth grants and Clavix tokens, the adapter
   returning the same caller shape for each. Log which kind is used.
3. Publish the Clavix metadata and point connectors to it; existing connectors keep working.
4. When the logs show no janus-oauth grant for the whole watch period, retire the janus-oauth grant
   endpoints and the metadata for them. Keys stay.
