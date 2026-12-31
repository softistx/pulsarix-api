import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import {
  Cancel,
  deliver,
  file,
  read,
  type SendingsWorld,
  send,
  sendings,
  signerAsks,
  signingLimit,
  startSendings,
  stop,
} from "~/document-sendings";
import { errorOf } from "~/media";
import { clientHeader } from "../../../http/csrf";

let world: SendingsWorld;
beforeAll(async () => {
  world = await startSendings();
}, 300_000);
afterAll(() => stop(world?.s3), 60_000);

async function linked() {
  const sending = await send(world, "fr");
  const { token } = await deliver(world, sending.id);
  return { sending, token };
}

const expire = async (id: string) =>
  (await sendings(world)).updateMany(
    { _id: new ObjectId(id) },
    { expiresAt: new Date(Date.now() - 1000) },
  );

const open = (token: string) => signerAsks(world, "open", { token });
const decline = (token: string, reason?: string) =>
  signerAsks(world, "decline", { token, reason });
const linkNotFound = "documents.errors.link-not-found";
const linkClosed = "documents.errors.link-closed";

describe("signingDocument", () => {
  test("shows the document and marks it opened once", async () => {
    const { sending, token } = await linked();
    const [first, second] = await Promise.all([open(token), open(token)]);
    expect(first.data).toMatchObject({
      state: "opened",
      organisationName: "North Star",
      documentName: "Agreement",
      signerName: "Ada Signer",
      signerLanguage: "fr",
      pageCount: 1,
      fields: [{ id: "sign", kind: "signature" }],
    });
    expect(second.data?.["state"]).toBe("opened");
    const after = await read(world, sending.id);
    expect(after.state).toBe("opened");
    expect(after.openedAt).not.toBeNull();
    expect(after.events.filter((e) => e.kind === "opened")).toHaveLength(1);
    expect(JSON.stringify(after)).not.toContain(token);
  });

  test("answers unknown, cancelled and malformed links identically", async () => {
    const { sending, token } = await linked();
    await world.as.call(Cancel, { id: sending.id });
    const unknown = `${token.slice(0, -4)}AAAA`;
    for (const bad of [token, unknown, "nothing"]) {
      expect(await open(bad)).toMatchObject({ code: linkNotFound });
    }
  });

  test("tells an expired link, with nothing to fill", async () => {
    const { sending, token } = await linked();
    await expire(sending.id);
    expect((await open(token)).data).toMatchObject({
      state: "expired",
      pageCount: null,
      fields: [],
    });
    expect((await decline(token)).code).toBe(linkClosed);
    const response = await file(world, token);
    expect(response.status).toBe(410);
    expect((await errorOf(response)).extensions["code"]).toBe(linkClosed);
  });

  test("declines once, keeping the reason", async () => {
    const { sending, token } = await linked();
    const answers = await Promise.all([
      decline(token, "  Not mine  "),
      decline(token, "Not mine"),
    ]);
    expect(answers.filter((a) => a.code === linkClosed)).toHaveLength(1);
    expect((await open(token)).data).toMatchObject({
      state: "declined",
      fields: [],
    });
    const after = await read(world, sending.id);
    expect(after.declineReason).toBe("Not mine");
    expect(after.events.filter((e) => e.kind === "declined")).toHaveLength(1);
    expect((await file(world, token)).status).toBe(410);
  });

  test("wants the client header and no origin", async () => {
    const { token } = await linked();
    const bare = await signerAsks(world, "open", { token }, {});
    expect(bare.status).toBe(403);
    const crossed = await signerAsks(
      world,
      "open",
      { token },
      { [clientHeader]: "spec", origin: "https://elsewhere.example.com" },
    );
    expect(crossed.status).toBe(403);
  });
});

describe("GET /public/signing/file", () => {
  test("answers the fillable PDF of the link, never cached or indexed", async () => {
    const { token } = await linked();
    const response = await file(world, token);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect((await file(world, token, "HEAD")).status).toBe(200);
    expect((await file(world, token, "POST")).status).toBe(405);
    expect((await file(world, "nothing")).status).toBe(404);
  });

  test("counts the address before anything is read", async () => {
    signingLimit.left = 0;
    try {
      const response = await file(world, "nothing");
      expect(response.status).toBe(429);
      expect((await open("nothing")).code).toBe(
        "auth.errors.too-many-attempts",
      );
    } finally {
      signingLimit.left = Number.POSITIVE_INFINITY;
    }
  });
});
