import { describe, expect, test } from "bun:test";
import { authApp, uniqueEmail } from "~/auth";
import { clientHeader } from "../../http/csrf";
import { type AvatarFetch, avatarRoutes } from "./avatar.routes";

const kit = authApp();
const png = new Uint8Array([137, 80, 78, 71]);

async function asked(
  fetcher: AvatarFetch,
  over: { viewer?: boolean; client?: boolean; picture?: string | null } = {},
) {
  const user = await kit.auth.accounts.user.create({
    email: uniqueEmail("av"),
    name: "Av",
  });
  const picture =
    over.picture === null
      ? null
      : (over.picture ?? "https://media.clavix.test/a.png");
  // The picture comes from the live profile, never from the account.
  const profiles = {
    profile: async () => ({
      name: "Av",
      givenName: null,
      familyName: null,
      locale: null,
      picture,
    }),
  };
  const run = avatarRoutes(profiles, fetcher) as unknown as (
    ctx: unknown,
    next: () => Promise<Response>,
  ) => Promise<Response>;
  return run(
    {
      request: new Request("https://api.test/media/avatar", {
        headers: over.client === false ? {} : { [clientHeader]: "spec" },
      }),
      viewer: over.viewer === false ? null : { id: user.id },
    },
    async () => new Response("next"),
  );
}

describe("GET /media/avatar", () => {
  test("streams the picture of the viewer's account, never cached publicly", async () => {
    let asked_url = "";
    const response = await asked(async (url) => {
      asked_url = String(url);
      return new Response(png, { headers: { "content-type": "image/png" } });
    });
    expect(asked_url).toBe("https://media.clavix.test/a.png");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("private, max-age=300");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(png);
  });

  test("refuses without the client header (403) or a viewer (401)", async () => {
    const never = (async () => {
      throw new Error("fetched");
    }) as AvatarFetch;
    expect((await asked(never, { client: false })).status).toBe(403);
    expect((await asked(never, { viewer: false })).status).toBe(401);
  });

  test("404 without a picture, for a non-image or a redirect, 503 when the provider is down", async () => {
    const never = (async () => {
      throw new Error("fetched");
    }) as AvatarFetch;
    expect((await asked(never, { picture: null })).status).toBe(404);
    expect(
      (
        await asked(
          async () =>
            new Response("<svg/>", {
              headers: { "content-type": "image/svg+xml" },
            }),
        )
      ).status,
    ).toBe(404);
    expect(
      (await asked(async () => new Response(null, { status: 302 }))).status,
    ).toBe(404);
    expect(
      (
        await asked((async () => {
          throw new Error("down");
        }) as AvatarFetch)
      ).status,
    ).toBe(503);
  });
});
