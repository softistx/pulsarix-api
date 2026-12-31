import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createMemoryMailer } from "@softistx/mail";
import {
  mailDeps,
  type SendingsWorld,
  signerAsks,
  startSendings,
  stop,
  stored,
  uiOrigin,
} from "~/document-sendings";
import { linkedSending, sha256, sign } from "~/document-signing";
import { accessOf } from "../../../core/access";
import { modules } from "../../registry";
import { serverManagers } from "../documents.server";
import { readFile } from "../documents.store";
import { type Recipient, sendSignedCopy } from "./signed-copy.service";

let world: SendingsWorld;
beforeAll(async () => {
  world = await startSendings();
}, 300_000);
afterAll(() => stop(world?.s3), 60_000);

const member: Recipient = {
  name: "Mia Member",
  email: "mia@example.com",
  language: "en",
};

async function signed() {
  const { sending, token } = await linkedSending(world);
  expect((await sign(world, token)).status).toBe(200);
  return sending.id;
}

const job = (sendingId: string, to: "signer" | "sender") => ({
  organisationId: world.organisation.id,
  sendingId,
  to,
});

const deps = (
  mailer = createMemoryMailer(),
  over: Partial<Parameters<typeof sendSignedCopy>[0]> = {},
) => ({
  ...mailDeps(mailer),
  manager: async () => member,
  read: readFile,
  ...over,
});

describe("sendSignedCopy", () => {
  test("mails each recipient the signed file, once", async () => {
    const id = await signed();
    const mailer = createMemoryMailer();
    expect(await sendSignedCopy(deps(mailer), job(id, "signer"))).toBe("sent");
    expect(await sendSignedCopy(deps(mailer), job(id, "sender"))).toBe("sent");
    expect(await sendSignedCopy(deps(mailer), job(id, "signer"))).toBe(
      "skipped",
    );
    expect(mailer.sent.map((m) => m.to)).toEqual([
      { name: "Ada Signer", address: "ada@example.com" },
      { name: member.name, address: member.email },
    ]);
    const record = await stored(world, id);
    expect(record.pendingCopies).toEqual([]);
    const [mail] = mailer.sent;
    expect(mail?.idempotencyKey).toBe(`document-${id}-signed-signer`);
    expect(mail?.text).toContain(record.signedSha256 ?? "none");
    const attached = mail?.attachments?.[0];
    expect(attached?.contentType).toBe("application/pdf");
    expect(sha256(attached?.content as Uint8Array)).toBe(
      record.signedSha256 ?? "",
    );
  });

  test("a failed copy waits alone, and its retry mails nobody twice", async () => {
    const id = await signed();
    const mailer = createMemoryMailer();
    await sendSignedCopy(deps(mailer), job(id, "signer"));
    mailer.failNext();
    await expect(
      sendSignedCopy(deps(mailer), job(id, "sender")),
    ).rejects.toThrow();
    expect((await stored(world, id)).pendingCopies).toEqual(["sender"]);
    expect(await sendSignedCopy(deps(mailer), job(id, "sender"))).toBe("sent");
    expect(await sendSignedCopy(deps(mailer), job(id, "signer"))).toBe(
      "skipped",
    );
    expect(mailer.sent).toHaveLength(2);
  });

  test("gives a link in place of a file too big to attach", async () => {
    const id = await signed();
    const mailer = createMemoryMailer();
    const big = async () => new Uint8Array(7 * 1024 * 1024 + 1);
    const over = deps(mailer, { read: big });
    await sendSignedCopy(over, job(id, "signer"));
    await sendSignedCopy(over, job(id, "sender"));
    const [toSigner, toSender] = mailer.sent;
    expect(toSigner?.attachments).toBeUndefined();
    expect(toSender?.text).toContain(`${uiOrigin}/documents/${id}`);
    const token = /\/s\/([\w.-]+)/.exec(toSigner?.text ?? "")?.[1] ?? "";
    const page = await signerAsks(world, "open", { token });
    expect(page.data?.["state"]).toBe("signed");
  });

  test("leaves a member who may no longer manage without a copy", async () => {
    const id = await signed();
    const mailer = createMemoryMailer();
    const gone = deps(mailer, { manager: async () => null });
    expect(await sendSignedCopy(gone, job(id, "sender"))).toBe("skipped");
    expect(mailer.sent).toHaveLength(0);
    expect((await stored(world, id)).pendingCopies).toEqual(["signer"]);
  });

  test("the server's manager is a member who may still manage", async () => {
    const manager = serverManagers(accessOf(modules));
    const id = world.organisation.id;
    expect(await manager(id, world.owner.id)).toMatchObject({
      email: expect.any(String),
    });
    expect(await manager(id, world.member.id)).toBeNull();
    expect(await manager(id, world.other.owner.id)).toBeNull();
  });
});
