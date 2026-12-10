import { describe, expect, test } from "bun:test";
import { alxia } from "@softistx/alxia";
import { mayViewPicture, pictureRoutes } from "./picture.routes";

const membership = {
  organizationsOf: async (id: string) =>
    (
      ({
        me: ["o1", "o2"],
        mate: ["o2"],
        stranger: ["o9"],
      }) as Record<string, string[]>
    )[id]?.map((organizationId) => ({ organizationId, role: "member" })) ?? [],
} as never;

describe("who may see whose picture", () => {
  test("the viewer sees their own", async () => {
    expect(await mayViewPicture(membership, { id: "me" }, "me")).toBe(true);
  });
  test("a member of a shared organisation is seen", async () => {
    expect(await mayViewPicture(membership, { id: "me" }, "mate")).toBe(true);
  });
  test("an account sharing no organisation, or nobody signed in, is refused", async () => {
    expect(await mayViewPicture(membership, { id: "me" }, "stranger")).toBe(
      false,
    );
    expect(await mayViewPicture(membership, null, "mate")).toBe(false);
  });
});

const png = new Uint8Array([137, 80, 78, 71]);
const ID = "mate";

function serve(viewer: { id: string } | null) {
  const asked: string[] = [];
  const machine = {
    user: async ({ id }: { id: string }) => {
      asked.push(id);
      return { picture: "https://clavix.test/p.png" };
    },
  };
  const { viewer: noteViewer, route } = pictureRoutes({
    machine: () => machine as never,
    issuer: () => "https://clavix.test",
    membership,
    fetch: (async () =>
      new Response(png, { headers: { "content-type": "image/png" } })) as never,
  });
  const app = alxia()
    .use(async (_, next) => next({ viewer }))
    .use(noteViewer as never)
    .plugin(route as never);
  return {
    asked,
    get: (id: string) =>
      app.fetch(
        new Request(`https://api.test/media/accounts/${id}/picture?v=1`),
      ),
  };
}

describe("GET /media/accounts/:accountId/picture", () => {
  test("an allowed account: the handler is called and streams the picture", async () => {
    const { get, asked } = serve({ id: "me" });
    const response = await get(ID);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(asked).toEqual([ID]);
  });

  test("a refused account is a 404 and Clavix is never read", async () => {
    const { get, asked } = serve({ id: "me" });
    expect((await get("stranger")).status).toBe(404);
    expect(asked).toEqual([]);
  });

  test("no viewer is a 404", async () => {
    expect((await serve(null).get(ID)).status).toBe(404);
  });
});
