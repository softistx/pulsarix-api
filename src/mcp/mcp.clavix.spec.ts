import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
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

const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

// A Clavix of the spec's own: its keys answered in place of the network, and
// access tokens signed with them.
async function fakeClavix() {
  const issuer = "https://pulsarix.clavixid.com";
  const keys = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const jwk = {
    ...(await crypto.subtle.exportKey("jwk", keys.publicKey)),
    kid: "spec",
    alg: "ES256",
    use: "sig",
  };
  const answer = (input: unknown) => {
    const url = input instanceof Request ? input.url : String(input);
    return Promise.resolve(
      Response.json(
        url.includes("/.well-known/o")
          ? { issuer, jwks_uri: `${issuer}/.well-known/jwks.json` }
          : { keys: [jwk] },
      ),
    );
  };
  const network = spyOn(globalThis, "fetch").mockImplementation(
    answer as unknown as typeof fetch,
  );
  const token = async (extra: Record<string, unknown>) => {
    const now = Math.floor(Date.now() / 1000);
    const body = `${encode({ alg: "ES256", kid: "spec", typ: "at+jwt" })}.${encode(
      {
        iss: issuer,
        aud: "https://pulsarix.softistx.com/mcp",
        sub: "someone",
        client_id: "a-client",
        jti: crypto.randomUUID(),
        iat: now,
        exp: now + 300,
        ...extra,
      },
    )}`;
    const signature = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      keys.privateKey,
      new TextEncoder().encode(body),
    );
    return `${body}.${Buffer.from(signature).toString("base64url")}`;
  };
  return { token, restore: () => network.mockRestore() };
}

test("a token bound to a DPoP key is refused as a Bearer", async () => {
  const issuer = await fakeClavix();
  try {
    const mcp = clavixMcp(authApp().auth);
    const send = async (claims: Record<string, unknown>) => {
      const token = await issuer.token(claims);
      const answer = await mcp.authenticate(
        new Request("https://pulsarix.softistx.com/mcp", {
          method: "POST",
          headers: { authorization: `Bearer ${token}` },
        }),
      );
      return (answer as Response).status;
    };
    // The control: the same token unbound verifies, and only lacks a scope.
    expect(await send({ scope: "profile" })).toBe(403);
    expect(await send({ scope: "profile", cnf: { jkt: "a-key" } })).toBe(401);
  } finally {
    issuer.restore();
  }
});
