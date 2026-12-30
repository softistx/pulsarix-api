import { describe, expect, test } from "bun:test";
import { protectedResource } from "@softistx/janus-oauth";
import { authApp, ownerWithOrganisation } from "~/auth";
import { today, tracked } from "~/time-entries";
import { createApp } from "../app";
import { janusViewer } from "../core/auth";
import { type McpAuth, scopesOf } from "./mcp.clavix";
import { mcpExclusions } from "./mcp.policy";

const resourceUrl = "https://pulsarix.softistx.com/mcp";
const resource = protectedResource({
  resource: resourceUrl,
  issuer: "https://pulsarix.clavixid.com",
  scopes: ["mcp:read", "mcp:write"],
});

// A stand-in for Clavix: `Bearer <session token>` names the account (janus's
// session), `x-spec-scopes` the scopes the token carries.
function specMcp(kit: ReturnType<typeof authApp>): McpAuth {
  const viewerOf = janusViewer(kit.auth);
  return {
    resource,
    async authenticate(request) {
      const viewer = await viewerOf(request);
      if (!viewer) return resource.challenge();
      const scopes = scopesOf(
        (request.headers.get("x-spec-scopes") ?? "mcp:read mcp:write").split(
          " ",
        ),
      );
      return scopes.includes("mcp:read")
        ? { viewer, scopes }
        : resource.insufficientScope(["mcp:read", "mcp:write"]);
    },
  };
}

const initialize = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "spec", version: "1" },
  },
};

describe("/mcp", () => {
  const kit = authApp();
  const app = createApp({
    auth: kit.auth,
    resolveViewer: janusViewer(kit.auth),
    mcp: specMcp(kit),
  });
  const post = (
    body: unknown,
    headers: Record<string, string> = {},
    path = "/mcp",
  ) =>
    Promise.resolve(
      app.fetch(
        new Request(`https://pulsarix.softistx.com${path}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            ...headers,
          },
          body: JSON.stringify(body),
        }),
      ),
    );
  const call = (name: string, args: unknown) => ({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name, arguments: args },
  });
  const textOf = async (response: Response) => {
    const raw = await response.text();
    return raw.includes("data:") ? raw : raw;
  };

  test("serves the RFC 9728 document of the resource, anonymously", async () => {
    for (const path of ["/.well-known/oauth-protected-resource/mcp"]) {
      const response = await app.fetch(
        new Request(`https://pulsarix.softistx.com${path}`),
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        resource: resourceUrl,
        authorization_servers: ["https://pulsarix.clavixid.com"],
        scopes_supported: ["mcp:read", "mcp:write"],
      });
    }
  });

  test("an anonymous call is 401 with the resource_metadata challenge", async () => {
    const response = await post(initialize);
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      'resource_metadata="https://pulsarix.softistx.com/.well-known/oauth-protected-resource/mcp"',
    );
  });

  test("an Origin header is 403, a valid token notwithstanding", async () => {
    const { owner } = await ownerWithOrganisation(kit);
    const response = await post(initialize, {
      authorization: `Bearer ${owner.token}`,
      origin: "https://evil.example",
    });
    expect(response.status).toBe(403);
  });

  test("a token without mcp:read is refused 403 insufficient_scope", async () => {
    const { owner } = await ownerWithOrganisation(kit);
    const response = await post(initialize, {
      authorization: `Bearer ${owner.token}`,
      "x-spec-scopes": "profile",
    });
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain(
      "insufficient_scope",
    );
  });

  test("a token opens the server and lists the three tools", async () => {
    const { owner } = await ownerWithOrganisation(kit);
    const headers = { authorization: `Bearer ${owner.token}` };
    const opened = await post(initialize, headers);
    expect(opened.status).toBe(200);
    const text = await textOf(opened);
    expect(text).toContain('"name":"pulsarix"');
    expect(text).toContain("Triage the intake");
    const tools = await post(
      { jsonrpc: "2.0", id: 3, method: "tools/list" },
      headers,
    );
    const listed = await textOf(tools);
    for (const name of ["graphql_schema", "graphql_query", "graphql_mutate"]) {
      expect(listed).toContain(name);
    }
  });

  test("reads as the caller, in the organisation of the URL", async () => {
    const { owner, organisation } = await ownerWithOrganisation(kit);
    const response = await post(
      call("graphql_query", { query: "{ viewer { id email } }" }),
      { authorization: `Bearer ${owner.token}` },
      `/mcp?organization=${organisation.id}`,
    );
    expect(response.status).toBe(200);
    expect(await textOf(response)).toContain(owner.id);
    const mine = await post(
      call("graphql_query", { query: "{ organisation { id } }" }),
      { authorization: `Bearer ${owner.token}` },
      `/mcp?organization=${organisation.id}`,
    );
    expect(await textOf(mine)).toContain(organisation.id);
  });

  test("hides account, sign-in and administration operations", async () => {
    const { owner } = await ownerWithOrganisation(kit);
    const response = await post(
      call("graphql_mutate", {
        query: "mutation { signOut }",
      }),
      { authorization: `Bearer ${owner.token}` },
    );
    const text = await textOf(response);
    expect(text).not.toContain('"signOut":');
    expect(mcpExclusions).toContain("Mutation.signIn");
    expect(mcpExclusions).toContain("Mutation.createWidgetKey");
  });

  test("a mcp:read token cannot write", async () => {
    const { owner, organisation } = await ownerWithOrganisation(kit);
    const response = await post(
      call("graphql_mutate", {
        query:
          'mutation { createProject(input: { key: "ZZZ", name: "Z" }) { id } }',
      }),
      {
        authorization: `Bearer ${owner.token}`,
        "x-spec-scopes": "mcp:read",
      },
      `/mcp?organization=${organisation.id}`,
    );
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain("mcp:write");
  });

  test("a mcp:write token writes as the caller", async () => {
    const { owner, organisation } = await ownerWithOrganisation(kit);
    const response = await post(
      call("graphql_mutate", {
        query:
          'mutation { createProject(input: { key: "ZZZ", name: "Z" }) { id key } }',
      }),
      { authorization: `Bearer ${owner.token}` },
      `/mcp?organization=${organisation.id}`,
    );
    expect(response.status).toBe(200);
    expect(await textOf(response)).toContain("ZZZ");
  });

  test("logs and reads time with the native operations, by scope", async () => {
    const { owner, organisation, issue } = await tracked();
    const target = `/mcp?organization=${organisation.id}`;
    const mine = { authorization: `Bearer ${owner.token}` };
    const log = call("graphql_mutate", {
      query: `mutation { logTime(issueId: "${issue.id}", input: { date: "${today()}", durationSeconds: 600 }) { durationSeconds } }`,
    });
    const refused = await post(
      log,
      { ...mine, "x-spec-scopes": "mcp:read" },
      target,
    );
    expect(refused.status).toBe(403);
    expect(await textOf(await post(log, mine, target))).toContain("600");
    const read = await post(
      call("graphql_query", { query: "{ timeSummary { totalSeconds } }" }),
      { ...mine, "x-spec-scopes": "mcp:read" },
      target,
    );
    expect(await textOf(read)).toContain("600");
  });
});
