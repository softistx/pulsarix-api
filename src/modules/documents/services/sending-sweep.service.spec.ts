import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import {
  deliver,
  read,
  type SendingsWorld,
  send,
  sendings,
  startSendings,
  stop,
  stored,
} from "~/document-sendings";
import { tenancy } from "../../../config/db";
import type { CopyJob, MailJob } from "../documents.dispatch";
import { sweepSendings } from "./sending-sweep.service";

let world: SendingsWorld;
beforeAll(async () => {
  world = await startSendings();
}, 300_000);
afterAll(() => stop(world?.s3), 60_000);

const DAY = 86_400_000;

async function sweep(now: Date, copies: CopyJob[] = []) {
  const queued: MailJob[] = [];
  await sweepSendings(
    {
      tenancy,
      dispatch: async (job) => void queued.push(job),
      dispatchCopy: async (job) => void copies.push(job),
    },
    now,
  );
  return queued.filter((job) => job.organisationId === world.organisation.id);
}

const kinds = async (id: string) =>
  (await read(world, id)).events.map((e) => e.kind);

describe("sweepSendings", () => {
  test("queues every e-mail still waiting", async () => {
    const sending = await send(world);
    const job = {
      organisationId: world.organisation.id,
      sendingId: sending.id,
      mail: 1,
    };
    expect(await sweep(new Date())).toContainEqual(job);
    await deliver(world, sending.id);
    expect(await sweep(new Date())).not.toContainEqual(job);
  });

  test("queues the signed copies still waiting, for a week", async () => {
    const sending = await send(world);
    await (await sendings(world)).updateMany(
      { _id: new ObjectId(sending.id) },
      { state: "signed", signedAt: new Date(), pendingCopies: ["sender"] },
    );
    const waiting = {
      organisationId: world.organisation.id,
      sendingId: sending.id,
      to: "sender" as const,
    };
    const soon: CopyJob[] = [];
    await sweep(new Date(), soon);
    expect(soon).toContainEqual(waiting);
    const late: CopyJob[] = [];
    await sweep(new Date(Date.now() + 8 * DAY), late);
    expect(late).not.toContainEqual(waiting);
  });

  test("reminds once, three days before the end, even run twice at once", async () => {
    const sending = await send(world);
    await deliver(world, sending.id);
    const end = Date.parse(sending.expiresAt);
    await sweep(new Date(end - 4 * DAY));
    expect(await kinds(sending.id)).not.toContain("reminded");
    const due = new Date(end - 2 * DAY);
    await Promise.all([sweep(due), sweep(due)]);
    expect((await stored(world, sending.id)).pendingMail).toMatchObject({
      no: 2,
      kind: "reminder",
    });
    await deliver(world, sending.id);
    await sweep(due);
    const reminded = (await kinds(sending.id)).filter((k) => k === "reminded");
    expect(reminded).toHaveLength(1);
  });

  test("expires past the end, once, and sends nothing more", async () => {
    const sending = await send(world);
    const after = new Date(Date.parse(sending.expiresAt) + 1000);
    const [first, second] = await Promise.all([sweep(after), sweep(after)]);
    const expired = (await kinds(sending.id)).filter((k) => k === "expired");
    expect(expired).toHaveLength(1);
    expect((await read(world, sending.id)).state).toBe("expired");
    for (const job of [...first, ...second]) {
      expect(job.sendingId).not.toBe(sending.id);
    }
  });
});
