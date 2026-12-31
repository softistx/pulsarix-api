import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { PDFDocument } from "pdf-lib";
import {
  Cancel,
  file,
  read,
  Sending,
  type SendingsWorld,
  sendings,
  signerAsks,
  signingLimit,
  startSendings,
  stop,
  stored,
} from "~/document-sendings";
import {
  download,
  signatureInput as input,
  linkedSending,
  sha256,
  sign as signed,
} from "~/document-signing";
import { bucketKeys, call, png } from "~/media";
import { tenancy } from "../../../config/db";
import { SYSTEM_ACTOR } from "../../../core/shared/actors";
import { signSending } from "./signature.service";

let world: SendingsWorld;
beforeAll(async () => {
  world = await startSendings();
}, 300_000);
afterAll(() => stop(world?.s3), 60_000);

const files = () => bucketKeys(world.s3, "organisations/");
const tenant = async () =>
  (await tenancy.databaseOf(world.organisation.id)).as(SYSTEM_ACTOR);

const linked = () => linkedSending(world);
const sign = (token: string, over?: Record<string, unknown>) =>
  signed(world, token, over);

async function unsigned(id: string) {
  const record = await stored(world, id);
  expect(record.state).not.toBe("signed");
  expect(record.signedFileKey).toBeNull();
}

describe("signDocument", () => {
  test("signs once: the file, its hashes and what each side reads", async () => {
    const { sending, token } = await linked();
    await signerAsks(world, "open", { token });
    expect((await sign(token)).status).toBe(200);

    const record = await stored(world, sending.id);
    expect(record).toMatchObject({
      state: "signed",
      pendingMail: null,
      pendingCopies: ["signer", "sender"],
    });
    expect(record.signedAt).toBeInstanceOf(Date);

    const signed = await download(await file(world, token));
    expect(record.signedSha256).toBe(sha256(signed));
    expect(record.filledSha256).toHaveLength(64);
    expect(record.sourceSha256).toHaveLength(64);
    const document = await PDFDocument.load(signed);
    expect(document.getForm().getFields()).toEqual([]);
    expect(document.getPageCount()).toBe(2);

    const { documentSending } = await world.as.call<{
      documentSending: Record<string, string>;
    }>(
      `query($id: ID!) { documentSending(id: $id) {
        state signedAt signedFileKey signedSha256 mailPending
        events { kind } } }`,
      { id: sending.id },
    );
    expect(documentSending).toMatchObject({
      state: "signed",
      signedSha256: record.signedSha256,
      signedFileKey: record.signedFileKey,
      mailPending: true,
    });
    expect((await read(world, sending.id)).events.map((e) => e.kind)).toContain(
      "signed",
    );
    const staff = await call(
      world.kit.app,
      `/media/documents/${record.signedFileKey}`,
      { token: world.owner.token, organisation: world.organisation.id },
    );
    expect(sha256(await download(staff))).toBe(record.signedSha256 ?? "");

    const page = await signerAsks(world, "open", { token });
    expect(page.data).toMatchObject({
      state: "signed",
      signedAt: record.signedAt?.toISOString(),
      fields: [],
    });
    expect((await sign(token)).code).toBe("documents.errors.link-closed");
    expect((await signerAsks(world, "decline", { token })).code).toBe(
      "documents.errors.link-closed",
    );
  });

  test("stops giving the signed file when the link ends", async () => {
    const { sending, token } = await linked();
    await sign(token);
    await (await sendings(world)).updateMany(
      { _id: new ObjectId(sending.id) },
      { expiresAt: new Date(Date.now() - 1000) },
    );
    expect((await file(world, token)).status).toBe(410);
  });

  test("reports every problem at once and signs nothing", async () => {
    const { sending, token } = await linked();
    const before = await files();
    const response = await world.kit.app.fetch(
      new Request("https://ui.pulsarix.test/public/graphql", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-pulsarix-client": "spec",
        },
        body: JSON.stringify({
          id: "signDocument",
          variables: {
            token,
            input: input({
              values: [{ fieldId: "agree", value: "false" }],
              consent: false,
              signature: Buffer.from("no picture").toString("base64"),
            }),
          },
        }),
      }),
    );
    const { errors } = (await response.json()) as {
      errors: { extensions: { fields: { path: string }[] } }[];
    };
    expect(errors[0]?.extensions.fields.map((f) => f.path).sort()).toEqual([
      "consent",
      "signature",
      "values.agree",
      "values.name",
    ]);
    await unsigned(sending.id);
    expect(await files()).toEqual(before);
  });

  test("refuses a picture the decoder cannot read", async () => {
    const { sending, token } = await linked();
    const broken = Buffer.from(png(30, 30));
    broken.fill(7, 41, 60);
    const answer = await sign(token, {
      signature: broken.toString("base64"),
    });
    expect(answer.code).toBe("validation.errors.invalid-input");
    await unsigned(sending.id);
  });

  test("closes to unknown, cancelled and expired links", async () => {
    const { sending, token } = await linked();
    expect((await sign("nothing")).code).toBe(
      "documents.errors.link-not-found",
    );
    await (await sendings(world)).updateMany(
      { _id: new ObjectId(sending.id) },
      { expiresAt: new Date(Date.now() - 1000) },
    );
    expect((await sign(token)).code).toBe("documents.errors.link-closed");
    await unsigned(sending.id);
    const other = await linked();
    await world.as.call(Cancel, { id: other.sending.id });
    expect((await sign(other.token)).code).toBe(
      "documents.errors.link-not-found",
    );
    await unsigned(other.sending.id);
  });

  test("counts the address before anything is read", async () => {
    signingLimit.left = 0;
    try {
      expect((await sign("nothing")).code).toBe(
        "auth.errors.too-many-attempts",
      );
    } finally {
      signingLimit.left = Number.POSITIVE_INFINITY;
    }
  });

  test("two tries at once sign once and leave one file", async () => {
    const { sending, token } = await linked();
    const before = await files();
    const answers = await Promise.all([sign(token), sign(token)]);
    expect(answers.map((a) => a.code ?? "signed").sort()).toEqual([
      "documents.errors.link-closed",
      "signed",
    ]);
    expect(await files()).toHaveLength(before.length + 1);
    const { events } = await read(world, sending.id);
    expect(events.filter((e) => e.kind === "signed")).toHaveLength(1);
  });

  // The sending is read, then cancelled, then signed: the order a cancel
  // arriving during the signature makes.
  test("a cancel arriving meanwhile wins, and the file is removed", async () => {
    const { sending } = await linked();
    const read = await stored(world, sending.id);
    await world.as.call(Cancel, { id: sending.id });
    const before = await files();
    const late = signSending(
      {
        mongo: await tenant(),
        sending: read,
        organisationName: "North Star",
        organisationId: world.organisation.id,
        hash: read.linkHashes[0] ?? "",
        ip: "203.0.113.1",
        now: new Date(),
      },
      input(),
    );
    await expect(late).rejects.toMatchObject({
      extensions: { code: "documents.errors.link-closed" },
    });
    expect(await files()).toEqual(before);
    const after = await world.as.call<{ documentSending: { state: string } }>(
      Sending,
      { id: sending.id },
    );
    expect(after.documentSending.state).toBe("cancelled");
  });

  test("stays unsigned, and may be tried again, when the file fails", async () => {
    const { sending, token } = await linked();
    const { versionId } = await stored(world, sending.id);
    const versions = (await tenant()).db.documentTemplateVersions;
    const version = await versions.findById(versionId);
    const move = (fillableKey: string) =>
      versions.updateMany({ _id: versionId }, { fillableKey });
    await move("00000000-0000-0000-0000-000000000000");
    expect((await sign(token)).code).toBe("documents.errors.signing-failed");
    await unsigned(sending.id);
    await move(version?.fillableKey ?? "");
    expect((await sign(token)).status).toBe(200);
  });
});
