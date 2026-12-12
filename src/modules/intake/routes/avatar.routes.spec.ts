import { describe, expect, test } from "bun:test";
import { alxia } from "@softistx/alxia";
import { world } from "~/requests";
import { IDENTITY_HEADER } from "../services";
import { handlerAvatarRoutes } from "./avatar.routes";

const UpdateIssue = `mutation($id: ID!, $input: UpdateIssueInput!, $projectId: ID!) {
  updateIssue(id: $id, input: $input, projectId: $projectId) { id }
}`;
const png = new Uint8Array([137, 80, 78, 71]);

// The route over the kit's intake, with a picture reader that records the
// account it is asked for (Clavix is not reached).
async function setup(pictureAnswer: () => Response) {
  const w = await world();
  const asked: string[] = [];
  const app = alxia().plugin(
    handlerAvatarRoutes(
      w.kit.intake,
      async (_request, accountId) => {
        asked.push(accountId);
        return pictureAnswer();
      },
      () => {},
    ),
  );
  const get = (
    requestId: string,
    sub: string | null,
    key = w.kit.key.publicKey,
  ) =>
    app.fetch(
      new Request(
        `https://api.pulsarix.test/public/requests/${requestId}/handler-avatar?key=${encodeURIComponent(key)}&v=1`,
        {
          headers: {
            origin: w.kit.site,
            ...(sub && { [IDENTITY_HEADER]: w.token(sub) }),
          },
        },
      ),
    );
  const assign = async (reportId: string) => {
    const issueId = await w.accept(reportId);
    await w.kit.asOwner.call(UpdateIssue, {
      id: issueId,
      input: { assigneeId: w.kit.owner.id },
    });
  };
  return { w, asked, get, assign };
}

const image = () =>
  new Response(png, { headers: { "content-type": "image/png" } });

describe("GET /public/requests/:id/handler-avatar", () => {
  test("the reporter of a handled request gets the handler's picture, with no account id", async () => {
    const { w, asked, get, assign } = await setup(image);
    const id = await w.file("ada");
    await assign(id);
    const response = await get(id, "ada");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(png);
    expect(asked).toEqual([w.kit.owner.id]);
    expect(response.headers.get("access-control-allow-origin")).toBe(
      w.kit.site,
    );
    const headers = JSON.stringify([...response.headers.entries()]);
    expect(headers).not.toContain(w.kit.owner.id);
  });

  test("another reporter, no identity or a malformed id: the same 404, nothing asked", async () => {
    const { w, asked, get, assign } = await setup(image);
    const id = await w.file("ada");
    await assign(id);
    const other = await get(id, "grace");
    expect(other.status).toBe(404);
    const text = await other.text();
    expect(text).not.toContain(w.kit.owner.id);
    expect((await get(id, null)).status).not.toBe(200);
    expect((await get("not-an-id", "ada")).status).toBe(404);
    expect(asked).toEqual([]);
  });

  test("a request the organisation handles has no avatar: 404, nothing asked", async () => {
    const { w, asked, get } = await setup(image);
    const id = await w.file("ada");
    const response = await get(id, "ada");
    expect(response.status).toBe(404);
    expect(asked).toEqual([]);
  });

  test("a handler with no picture: the picture's own 404 is passed on", async () => {
    const { w, get, assign } = await setup(
      () => new Response(null, { status: 404 }),
    );
    const id = await w.file("ada");
    await assign(id);
    expect((await get(id, "ada")).status).toBe(404);
  });
});
