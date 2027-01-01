import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createMemoryMailer } from "@softistx/mail";
import {
  Cancel,
  deliver,
  jobOf,
  mailDeps,
  Remind,
  Resend,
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
  uiOrigin,
} from "~/document-sendings";
import { MAX_LINKS } from "../rules";
import { sendSigningMail } from "./sending-mail.service";

let world: SendingsWorld;
beforeAll(async () => {
  world = await startSendings();
}, 300_000);
afterAll(() => stop(world?.s3), 60_000);

describe("sendSigningMail", () => {
  test("writes the signer once, in their language, with their link", async () => {
    const sending = await send(world, "fr");
    const job = await jobOf(world, sending.id);
    const { mail, token } = await deliver(world, sending.id);
    expect(mail?.to).toEqual({
      name: "Ada Signer",
      address: "ada@example.com",
    });
    expect(mail?.idempotencyKey).toBe(`document-${sending.id}-1`);
    expect(mail?.text).toContain(`${uiOrigin}/s/${token}`);
    const after = await stored(world, sending.id);
    expect(after.pendingMail).toBeNull();
    expect(after.linkHashes).toHaveLength(1);
    expect(JSON.stringify(after)).not.toContain(token.split(".").at(-1));
    expect(await sendSigningMail(mailDeps(), job)).toBe("skipped");
  });

  test("prints the sender's message in an invitation, not in a reminder", async () => {
    const templateId = await template(world);
    const { createDocumentSending: sending } = await world.as.call<{
      createDocumentSending: SendingRow;
    }>(Send, {
      input: { templateId, signers: [signer], message: "Please <b>sign</b>." },
    });
    const invitation = await deliver(world, sending.id);
    expect(invitation.mail?.text).toContain("Please <b>sign</b>.");
    expect(invitation.mail?.html).toContain("Please &lt;b&gt;sign&lt;/b&gt;.");
    await world.as.call(Remind, { id: sending.id });
    const reminder = await deliver(world, sending.id);
    expect(reminder.mail?.text).not.toContain("Please");
    expect(reminder.mail?.html).not.toContain("Please");
    await world.as.call(Resend, { id: sending.id });
    const again = await deliver(world, sending.id);
    expect(again.mail?.text).toContain("Please <b>sign</b>.");
  });

  test("sends nothing once the sending is cancelled", async () => {
    const sending = await send(world);
    const job = await jobOf(world, sending.id);
    await world.as.call(Cancel, { id: sending.id });
    const mailer = createMemoryMailer();
    expect(await sendSigningMail(mailDeps(mailer), job)).toBe("skipped");
    expect(mailer.sent).toHaveLength(0);
  });

  test("a failed send stays waiting, and its retry sends a working link", async () => {
    const sending = await send(world);
    const mailer = createMemoryMailer();
    mailer.failNext();
    const job = await jobOf(world, sending.id);
    await expect(sendSigningMail(mailDeps(mailer), job)).rejects.toThrow();
    expect((await stored(world, sending.id)).pendingMail?.no).toBe(1);
    expect(await sendSigningMail(mailDeps(mailer), job)).toBe("sent");
    const token = /\/s\/([\w.-]+)/.exec(mailer.sent[0]?.text ?? "")?.[1] ?? "";
    expect((await signerAsks(world, "open", { token })).data?.["state"]).toBe(
      "opened",
    );
  });

  test("keeps a bounded number of links, the newest", async () => {
    const sending = await send(world);
    const tokens = [(await deliver(world, sending.id)).token];
    for (let i = 0; i < MAX_LINKS; i += 1) {
      await world.as.call(Remind, { id: sending.id });
      tokens.push((await deliver(world, sending.id)).token);
    }
    expect((await stored(world, sending.id)).linkHashes).toHaveLength(
      MAX_LINKS,
    );
    const oldest = await signerAsks(world, "open", { token: tokens[0] });
    expect(oldest.code).toBe("documents.errors.link-not-found");
  }, 60_000);
});
