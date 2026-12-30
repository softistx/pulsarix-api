# Connecting an AI assistant over MCP

pulsarix-api serves the Model Context Protocol at `POST /mcp` (stateless, JSON). An assistant such as
Claude or Claude Code signs in through Clavix and then works the queue as the signed-in user: it reads
intake requests and issues, creates and links issues, comments, moves a status and logs time.

## Endpoint

| Item              | Value                                                                    |
| ----------------- | ------------------------------------------------------------------------ |
| MCP URL           | `https://pulsarix.softistx.com/mcp`                                      |
| Resource metadata | `https://pulsarix.softistx.com/.well-known/oauth-protected-resource/mcp` |
| Authorization     | `https://pulsarix.clavixid.com` (Clavix), dynamic client registration    |
| Scopes            | `mcp:read`, `mcp:write` (write implies read)                             |
| Token             | plain `Bearer`, audience = the MCP URL (no DPoP)                         |

## Connect

- **Claude (custom connector)**: Settings, Connectors, add a custom connector, URL
  `https://pulsarix.softistx.com/mcp`. Claude discovers Clavix from the metadata, registers itself and
  opens the Clavix sign-in.
- **Claude Code**: `claude mcp add --transport http pulsarix https://pulsarix.softistx.com/mcp`, then
  `/mcp` in a session to sign in.

## Scopes

- `mcp:read`: `graphql_schema` and `graphql_query`. Without it the call answers 403 `insufficient_scope`.
- `mcp:write`: also `graphql_mutate`. A read-only token does not see mutations in `graphql_schema` and
  a mutation answers 403 `insufficient_scope`.

## Choosing the organisation

The assistant acts in one organisation at a time. A hosted connector cannot set headers, so put the
organisation on the URL: `https://pulsarix.softistx.com/mcp?organization=<organization id>`. It is
copied to the `x-organization-id` header the GraphQL API reads. Without it the API's default applies
(the account's only or first organisation).

## What is hidden

Not offered over MCP, whatever the scope: subscriptions, account and sign-in operations, second-factor
and session management, invitations, widget keys, organisation administration (the writes of the translation
glossary included), billing (settings, rates, previews, statements and billings: every `billing*` query,
`projectBillingSettings`, their updates, `markAsInvoiced` and `releaseBilling`; a time entry says only
whether it is `billed`) and API keys
(`src/mcp/mcp.policy.ts`). A hidden operation is absent from `graphql_schema` and refused if called.

## Limits and notes

- Body capped at 256 KiB; a browser `Origin` header is refused (403).
- Writes are not stamped as coming from MCP: the schema has no source field. They appear as the user's.
- There is no per-call rate limit yet (the API has no Throttle port); Clavix's token lifetime and the
  GraphQL limits apply.
- Clavix keys unavailable gives 503, a missing or bad token 401 with a `WWW-Authenticate` challenge.

## Configuration

`CLAVIX_ISSUER` (default `https://pulsarix.clavixid.com`) and `CLAVIX_MCP_RESOURCE` (default: the API
origin plus `/mcp`). The compose file routes `/mcp` and `/.well-known/oauth-protected-resource*` on the
public host to the API.
