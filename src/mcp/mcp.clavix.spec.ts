import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import { clavixMcp, scopesOf } from "./mcp.clavix";

const names = [
  "CLAVIX_ISSUER",
  "CLAVIX_AUDIENCE",
  "CLAVIX_API_ORIGIN",
  "CLAVIX_MCP_RESOURCE",
] as const;
const saved = names.map((name) => Bun.env[name]);

beforeAll(() => {
  Bun.env["CLAVIX_ISSUER"] = "https://pulsarix.clavixid.com";
  Bun.env["CLAVIX_AUDIENCE"] = "https://pulsarix.softistx.com/graphql";
  Bun.env["CLAVIX_API_ORIGIN"] = "https://pulsarix.softistx.com";
  delete Bun.env["CLAVIX_MCP_RESOURCE"];
});
afterAll(() => {
  names.forEach((name, index) => {
    const value = saved[index];
    if (value === undefined) delete Bun.env[name];
    else Bun.env[name] = value;
  });
});

describe("the Clavix adapter of /mcp", () => {
  const { auth } = authApp();
  const request = (authorization?: string) =>
    new Request("https://pulsarix.softistx.com/mcp", {
      method: "POST",
      ...(authorization && { headers: { authorization } }),
    });

  test("names its own resource and the issuer in the RFC 9728 document", async () => {
    const mcp = clavixMcp(auth);
    const response = await mcp.resource.metadata(
      new Request(
        "https://pulsarix.softistx.com/.well-known/oauth-protected-resource/mcp",
      ),
    );
    expect(await response.json()).toMatchObject({
      resource: "https://pulsarix.softistx.com/mcp",
      authorization_servers: ["https://pulsarix.clavixid.com"],
      scopes_supported: ["mcp:read", "mcp:write"],
    });
  });

  test("no token and a bad token are 401 with the challenge", async () => {
    const mcp = clavixMcp(auth);
    for (const header of [undefined, "Bearer not.a.jwt", "DPoP abc"]) {
      const answer = await mcp.authenticate(request(header));
      expect(answer).toBeInstanceOf(Response);
      expect((answer as Response).status).toBe(401);
      expect((answer as Response).headers.get("www-authenticate")).toContain(
        "resource_metadata=",
      );
    }
  });

  test("mcp:write implies mcp:read", () => {
    expect(scopesOf(["mcp:write"])).toEqual(["mcp:read", "mcp:write"]);
    expect(scopesOf(["profile"])).toEqual(["profile"]);
  });
});
