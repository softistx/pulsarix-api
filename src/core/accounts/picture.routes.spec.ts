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
    expect(await mayViewPicture(membership, nobody, { id: "me" }, "me")).toBe(
      true,
    );
  });
  test("a member of a shared organisation is seen", async () => {
    expect(await mayViewPicture(membership, nobody, { id: "me" }, "mate")).toBe(
      true,
    );
  });
  test("an account sharing no organisation, or nobody signed in, is refused", async () => {
    expect(
      await mayViewPicture(membership, nobody, { id: "me" }, "stranger"),
    ).toBe(false);
    expect(await mayViewPicture(membership, nobody, null, "mate")).toBe(false);
  });
  test("an operator sees another operator, never the other way in", async () => {
    const operators = operatorsAre("me", "stranger");
    const may = (viewer: string, account: string) =>
      mayViewPicture(membership, operators, { id: viewer }, account);
    expect(await may("me", "stranger")).toBe(true);
    // An operator and an account that is none, both ways round.
    expect(await may("me", "outsider")).toBe(false);
    expect(await may("outsider", "me")).toBe(false);
    expect(await mayViewPicture(membership, operators, null, "stranger")).toBe(
      false,
    );
  });
});

const nobody = async () => false;
const operatorsAre =
  (...ids: string[]) =>
  async (id: string) =>
    ids.includes(id);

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
  const { route } = pictureRoutes({
    machine: () => machine as never,
    issuer: () => "https://clavix.test",
    membership,
    isOperator: nobody,
    fetch: (async () =>
      new Response(png, { headers: { "content-type": "image/png" } })) as never,
  });
  const app = alxia()
    .use(async (_, next) => next({ viewer }))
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
