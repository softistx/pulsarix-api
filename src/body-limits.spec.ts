import { describe, expect, test } from "bun:test";
import { protectedResource } from "@softistx/janus-oauth";
import { authApp } from "~/auth";
import { BODY_LIMIT, createApp } from "./app";
import { janusViewer, type Viewer } from "./core/auth";
import { MCP_BODY_LIMIT } from "./mcp";
import { scopesOf } from "./mcp/mcp.clavix";
import { maxFileBytes } from "./modules/intake/intake.files.kinds";
import { PUBLIC_BODY_LIMIT } from "./modules/intake/routes/public-graphql.routes";

// Which limit holds each route that reads a body: `bodyLimit()` is scoped by
// where it stands in the app's chain and by the plugin that declares it.
const kit = authApp();
const app = createApp({
  auth: kit.auth,
  resolveViewer: janusViewer(kit.auth),
  mcp: {
    resource: protectedResource({
      resource: "https://pulsarix.softistx.com/mcp",
      issuer: "https://pulsarix.clavixid.com",
      scopes: ["mcp:read"],
    }),
    // The gate runs before the body is read: a caller that passes it.
    authenticate: async () => ({
      viewer: { id: "spec" } as Viewer,
      scopes: scopesOf(["mcp:read"]),
    }),
  },
});

const send = async (path: string, bytes: number, method = "POST") => {
  const body = "x".repeat(bytes);
  const response = await app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        "content-length": String(body.length),
        "x-pulsarix-client": "spec",
      },
      body,
    }),
  );
  return response.status;
};

describe("body limits", () => {
  test("/graphql refuses a body past the app's limit", async () => {
    expect(await send("/graphql", BODY_LIMIT + 1)).toBe(413);
  });

  test("/public/graphql holds its own limit, over the app's", async () => {
    expect(await send("/public/graphql", BODY_LIMIT + 1)).not.toBe(413);
    expect(await send("/public/graphql", PUBLIC_BODY_LIMIT + 1)).toBe(413);
  });

  test("the report file upload holds its own limit, over the app's", async () => {
    const path = "/public/media/report-files/slot";
    expect(await send(path, BODY_LIMIT + 1, "PUT")).not.toBe(413);
    expect(await send(path, maxFileBytes + 1, "PUT")).toBe(413);
  });

  test("/mcp holds its own limit, over the app's", async () => {
    expect(await send("/mcp", BODY_LIMIT + 1)).not.toBe(413);
    expect(await send("/mcp", MCP_BODY_LIMIT + 1)).toBe(413);
  });
});
