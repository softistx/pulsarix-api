import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  Cancel,
  deliver,
  Remind,
  Resend,
  read,
  Send,
  type SendingRow,
  type SendingsWorld,
  send,
  signer,
  signerAsks,
  startSendings,
  stop,
  stored,
  template,
} from "~/document-sendings";
import { codeOf } from "~/http";

let world: SendingsWorld;
beforeAll(async () => {
  world = await startSendings();
}, 300_000);
afterAll(() => stop(world?.s3), 60_000);

const refused = async (input: Record<string, unknown>) =>
  codeOf(await world.as.attempt(Send, { input }));

const linkNotFound = "documents.errors.link-not-found";
const closed = "documents.errors.sending-closed";

describe("createDocumentSending", () => {
  test("sends a published template to one signer, its e-mail waiting", async () => {
    const sending = await send(world, "fr");
    expect(sending).toMatchObject({
      documentName: "Agreement",
      versionNumber: 1,
      state: "sent",
      signers: [{ ...signer, language: "fr" }],
      mailPending: true,
      events: [{ kind: "created" }],
    });
    expect(sending.events[0]?.by).toBeTruthy();
    const days =
      (Date.parse(sending.expiresAt) - Date.parse(sending.sentAt)) / 86_400_000;
    expect(days).toBe(30);
    expect((await stored(world, sending.id)).linkHashes).toEqual([]);
  });

  test("refuses a template never published, archived or unknown", async () => {
    const draft = await template(world, false);
    expect(await refused({ templateId: draft, signers: [signer] })).toBe(
      "documents.errors.not-published",
    );
    const archived = await template(world);
    await world.as.call(
      `mutation($id: ID!) { archiveDocumentTemplate(id: $id) { id } }`,
      { id: archived },
    );
    expect(await refused({ templateId: archived, signers: [signer] })).toBe(
      "documents.errors.archived",
    );
    expect(
      await refused({
        templateId: "0123456789abcdef01234567",
        signers: [signer],
      }),
    ).toBe("documents.errors.not-found");
  });

  test("refuses a name the signed document could not draw", async () => {
    const templateId = await template(world);
    const signers = [{ name: "\u674e\u660e", email: signer.email }];
    const result = await world.as.attempt(Send, {
      input: { templateId, signers },
    });
    expect(result.errors?.[0]?.extensions?.["fields"]).toEqual([
      expect.objectContaining({
        path: "signers.0.name",
        code: "documents.errors.unsupported-characters",
      }),
    ]);
  });

  test("accepts exactly one signer with a name and an address", async () => {
    const templateId = await template(world);
    for (const signers of [
      [],
      [signer, signer],
      [{ name: "  ", email: signer.email }],
      [{ name: "Ada", email: "not-an-address" }],
    ]) {
      expect(await refused({ templateId, signers })).toBeTruthy();
    }
  });

  test("is for managers of the organisation, and stays in it", async () => {
    const sending = await send(world);
    const member = world.kit.client(world.member.token, {
      organisation: world.organisation.id,
    });
    expect(
      codeOf(
        await member.attempt(
          `query($id: ID!) { documentSending(id: $id) { id } }`,
          { id: sending.id },
        ),
      ),
    ).toBe("auth.errors.forbidden");
    expect(codeOf(await member.attempt(Cancel, { id: sending.id }))).toBe(
      "auth.errors.forbidden",
    );
    const other = world.kit.client(world.other.owner.token, {
      organisation: world.other.organisation.id,
    });
    expect(codeOf(await other.attempt(Cancel, { id: sending.id }))).toBe(
      "documents.errors.sending-not-found",
    );
  });
});

describe("documentSendings", () => {
  test("lists the newest first, by state and template, a page at a time", async () => {
    const first = await send(world);
    const second = await send(world);
    await world.as.call(Cancel, { id: first.id });
    const list = async (variables: Record<string, unknown>) =>
      (
        await world.as.call<{
          documentSendings: {
            nodes: { id: string }[];
            endCursor: string | null;
            hasNextPage: boolean;
          };
        }>(
          `query($filter: DocumentSendingFilter, $first: Int, $after: String) {
            documentSendings(filter: $filter, first: $first, after: $after) {
              nodes { id } endCursor hasNextPage } }`,
          variables,
        )
      ).documentSendings;
    const page = await list({ first: 1 });
    expect(page.nodes).toEqual([{ id: second.id }]);
    expect(page.hasNextPage).toBe(true);
    const next = await list({ first: 1, after: page.endCursor });
    expect(next.nodes).toEqual([{ id: first.id }]);
    const cancelled = await list({
      filter: { state: "cancelled", templateId: first.templateId },
    });
    expect(cancelled.nodes).toEqual([{ id: first.id }]);
  });
});

describe("the sender's message", () => {
  test("is kept trimmed, and blank is none", async () => {
    const templateId = await template(world);
    const create = async (message: string) => {
      const data = await world.as.call<{ createDocumentSending: SendingRow }>(
        Send,
        { input: { templateId, signers: [signer], message } },
      );
      return read(world, data.createDocumentSending.id);
    };
    expect((await create("  Hello,\r\nsee you. \n")).message).toBe(
      "Hello,\nsee you.",
    );
    expect((await create(" \n ")).message).toBeNull();
    expect((await send(world)).message).toBeNull();
  });

  test("is refused past 1000 characters", async () => {
    const templateId = await template(world);
    const result = await world.as.attempt(Send, {
      input: { templateId, signers: [signer], message: "a".repeat(1001) },
    });
    expect(codeOf(result)).toBe("validation.errors.invalid-input");
    expect(result.errors?.[0]?.extensions?.["fields"]).toEqual([
      expect.objectContaining({ path: "message" }),
    ]);
  });
});

describe("remind, cancel and send again", () => {
  test("a reminder waits once, and keeps the earlier link", async () => {
    const sending = await send(world);
    const waiting = await world.as.call<{ remindDocumentSending: SendingRow }>(
      Remind,
      { id: sending.id },
    );
    expect(waiting.remindDocumentSending.events).toHaveLength(1);
    const first = await deliver(world, sending.id);
    const { remindDocumentSending: reminded } = await world.as.call<{
      remindDocumentSending: SendingRow;
    }>(Remind, { id: sending.id });
    expect(reminded.mailPending).toBe(true);
    expect(reminded.remindedAt).not.toBeNull();
    const second = await deliver(world, sending.id);
    for (const { token } of [first, second]) {
      expect((await signerAsks(world, "open", { token })).data?.["state"]).toBe(
        "opened",
      );
    }
  });

  test("cancelling ends every link, once", async () => {
    const sending = await send(world);
    const { token } = await deliver(world, sending.id);
    for (let i = 0; i < 2; i += 1) {
      const data = await world.as.call<{ cancelDocumentSending: SendingRow }>(
        Cancel,
        { id: sending.id },
      );
      expect(data.cancelDocumentSending.state).toBe("cancelled");
    }
    const kinds = (await read(world, sending.id)).events.map((e) => e.kind);
    expect(kinds).toEqual(["created", "mailed", "cancelled"]);
    expect((await signerAsks(world, "open", { token })).code).toBe(
      linkNotFound,
    );
    expect(codeOf(await world.as.attempt(Remind, { id: sending.id }))).toBe(
      closed,
    );
    expect(codeOf(await world.as.attempt(Resend, { id: sending.id }))).toBe(
      closed,
    );
  });

  test("sending again replaces the link", async () => {
    const sending = await send(world);
    const old = await deliver(world, sending.id);
    const { resendDocumentSending } = await world.as.call<{
      resendDocumentSending: SendingRow;
    }>(Resend, { id: sending.id });
    expect(resendDocumentSending).toMatchObject({
      state: "sent",
      openedAt: null,
      mailPending: true,
    });
    const fresh = await deliver(world, sending.id);
    expect((await signerAsks(world, "open", { token: old.token })).code).toBe(
      linkNotFound,
    );
    expect(
      (await signerAsks(world, "open", { token: fresh.token })).data?.["state"],
    ).toBe("opened");
  });

  test("two cancellations at once record one", async () => {
    const sending = await send(world);
    await Promise.all([
      world.as.attempt(Cancel, { id: sending.id }),
      world.as.attempt(Cancel, { id: sending.id }),
    ]);
    const kinds = (await read(world, sending.id)).events.map((e) => e.kind);
    expect(kinds).toEqual(["created", "cancelled"]);
  });
});
