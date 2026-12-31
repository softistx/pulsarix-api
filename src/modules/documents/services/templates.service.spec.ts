import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { TestS3 } from "@softistx/s3/testing";
import { PDFDocument } from "pdf-lib";
import { authApp, memberWith, ownerWithOrganisation } from "~/auth";
import { codeOf } from "~/http";
import { bucketKeys, call, errorOf, startMediaS3 } from "~/media";
import {
  encryptedPdf,
  heavyPdf,
  pagesPdf,
  plainPdf,
  signedPdf,
} from "../../../../test/documents";

// The templates through the real app: the upload route, GraphQL and a real S3
// API.
let s3: TestS3;
let kit: ReturnType<typeof authApp>;
let world: Awaited<ReturnType<typeof setup>>;

async function setup() {
  const { owner, organisation } = await ownerWithOrganisation(kit);
  const member = await memberWith(kit, organisation.id, owner.token, "member");
  const other = await ownerWithOrganisation(kit, "South Star");
  const as = kit.client(owner.token, { organisation: organisation.id });
  return { owner, organisation, member, other, as };
}

beforeAll(async () => {
  const started = await startMediaS3();
  s3 = started.s3;
  kit = authApp({ media: started.media });
  world = await setup();
}, 300_000);
afterAll(() => s3.stop(), 60_000);

const put = (
  bytes: Uint8Array,
  token = world.owner.token,
  organisation = world.organisation.id,
) =>
  call(kit.app, "/media/documents", {
    method: "PUT",
    token,
    organisation,
    headers: {
      "content-type": "application/pdf",
      "content-length": String(bytes.length),
    },
    body: bytes as unknown as BodyInit,
  });

const upload = async (bytes: Uint8Array) => {
  const response = await put(bytes);
  expect(response.status).toBe(200);
  return (await response.json()) as { key: string; pageCount: number };
};

const download = (
  key: string,
  token = world.owner.token,
  organisation = world.organisation.id,
) => call(kit.app, `/media/documents/${key}`, { token, organisation });

const stored = () =>
  bucketKeys(s3, `organisations/${world.organisation.id}/documents/`);

interface Template {
  id: string;
  name: string;
  sourceKey: string;
  pageCount: number;
  fields: { id: string }[];
  published: {
    number: number;
    sourceSha256: string;
    fillableKey: string;
    fields: { id: string }[];
  } | null;
  archivedAt: string | null;
  version: number;
}

const template = `id name sourceKey pageCount fields { id } archivedAt version
  published { number sourceSha256 fillableKey fields { id } }`;
const Create = `mutation($input: CreateDocumentTemplateInput!) {
  createDocumentTemplate(input: $input) { ${template} } }`;
const Update = `mutation($id: ID!, $input: UpdateDocumentTemplateInput!) {
  updateDocumentTemplate(id: $id, input: $input) { ${template} } }`;
const Publish = `mutation($id: ID!, $version: Int) {
  publishDocumentTemplate(id: $id, version: $version) { ${template} } }`;
const Archive = `mutation($id: ID!) {
  archiveDocumentTemplate(id: $id) { ${template} } }`;
const Restore = `mutation($id: ID!) {
  restoreDocumentTemplate(id: $id) { ${template} } }`;
const One = `query($id: ID!) { documentTemplate(id: $id) { ${template} } }`;
const All = `query($all: Boolean) {
  documentTemplates(includeArchived: $all) { id name } }`;

const signature = {
  id: "sign",
  kind: "signature",
  label: "Signature",
  page: 0,
  x: 0.5,
  y: 0.8,
  width: 0.3,
  height: 0.1,
};

async function created(name: string) {
  const { key } = await upload(await plainPdf());
  const data = await world.as.call<{ createDocumentTemplate: Template }>(
    Create,
    { input: { name, sourceKey: key } },
  );
  return data.createDocumentTemplate;
}

describe("PUT /media/documents", () => {
  test("answers the key and page count of a PDF of several megabytes", async () => {
    expect((await upload(await pagesPdf(2))).pageCount).toBe(2);
    expect((await upload(await heavyPdf(3 * 1024 * 1024))).pageCount).toBe(1);
  });

  test("refuses each unfit file with its code and keeps nothing", async () => {
    const before = await stored();
    for (const [bytes, code] of [
      [encryptedPdf(), "encrypted"],
      [await signedPdf(), "already-signed"],
      [await pagesPdf(51), "too-many-pages"],
      [new TextEncoder().encode("%PDF-1.4 damaged"), "unreadable"],
      [await heavyPdf(11 * 1024 * 1024), "too-large"],
    ] as const) {
      const refused = await errorOf(await put(bytes));
      expect(refused.extensions["code"]).toBe(`documents.errors.${code}`);
    }
    expect(await stored()).toEqual(before);
  });

  test("needs organisation:manage", async () => {
    const response = await put(await plainPdf(), world.member.token);
    expect(response.status).toBe(403);
  });
});

describe("document templates", () => {
  test("are drafted, then published as a frozen version", async () => {
    const made = await created("Accord");
    expect(made).toMatchObject({ pageCount: 1, fields: [], published: null });

    const unsigned = await world.as.attempt(Publish, { id: made.id });
    expect(codeOf(unsigned)).toBe("documents.errors.signature-required");

    const outside = await world.as.attempt(Update, {
      id: made.id,
      input: { fields: [{ ...signature, page: 3 }] },
    });
    expect(outside.errors?.[0]?.extensions?.fields).toEqual([
      expect.objectContaining({ path: "fields.0.page" }),
    ]);

    const { updateDocumentTemplate: saved } = await world.as.call<{
      updateDocumentTemplate: Template;
    }>(Update, {
      id: made.id,
      input: { fields: [signature], version: made.version },
    });
    expect(saved.fields).toEqual([{ id: "sign" }]);

    const stale = await world.as.attempt(Update, {
      id: made.id,
      input: { name: "Other", version: made.version },
    });
    expect(codeOf(stale)).toBe("documents.errors.stale-version");

    const { publishDocumentTemplate: first } = await world.as.call<{
      publishDocumentTemplate: Template;
    }>(Publish, { id: made.id, version: saved.version });
    const published = first.published;
    if (!published) throw new Error("not published");
    const source = await (await download(made.sourceKey)).arrayBuffer();
    expect(published.number).toBe(1);
    expect(published.sourceSha256).toBe(
      new Bun.CryptoHasher("sha256").update(source).digest("hex"),
    );
    const fillable = await download(published.fillableKey);
    const form = (
      await PDFDocument.load(await fillable.arrayBuffer())
    ).getForm();
    expect(form.getFields().map((field) => field.getName())).toEqual(["sign"]);

    await world.as.call(Update, {
      id: made.id,
      input: { fields: [signature, { ...signature, id: "second" }] },
    });
    const { documentTemplate: draft } = await world.as.call<{
      documentTemplate: Template;
    }>(One, { id: made.id });
    expect(draft.published?.fields).toEqual([{ id: "sign" }]);

    const { publishDocumentTemplate: again } = await world.as.call<{
      publishDocumentTemplate: Template;
    }>(Publish, { id: made.id });
    expect(again.published?.number).toBe(2);
    expect((await download(published.fillableKey)).status).toBe(200);
  });

  test("are archived and restored, never written while archived", async () => {
    const made = await created("Bail");
    await world.as.call(Archive, { id: made.id });
    const refused = await world.as.attempt(Update, {
      id: made.id,
      input: { name: "Bail 2" },
    });
    expect(codeOf(refused)).toBe("documents.errors.archived");

    const names = async (all: boolean) =>
      (
        await world.as.call<{ documentTemplates: { name: string }[] }>(All, {
          all,
        })
      ).documentTemplates.map((found) => found.name);
    expect(await names(false)).not.toContain("Bail");
    expect(await names(true)).toContain("Bail");

    const { restoreDocumentTemplate: back } = await world.as.call<{
      restoreDocumentTemplate: Template;
    }>(Restore, { id: made.id });
    expect(back.archivedAt).toBeNull();
  });

  test("are refused to who may not manage the organisation", async () => {
    const made = await created("Devis");
    const member = kit.client(world.member.token, {
      organisation: world.organisation.id,
    });
    expect(codeOf(await member.attempt(One, { id: made.id }))).toBe(
      "auth.errors.forbidden",
    );
    expect(codeOf(await member.attempt(Archive, { id: made.id }))).toBe(
      "auth.errors.forbidden",
    );
    expect((await download(made.sourceKey, world.member.token)).status).toBe(
      403,
    );
  });

  test("stay inside their organisation", async () => {
    const made = await created("Mandat");
    const { owner, organisation } = world.other;
    const stranger = kit.client(owner.token, {
      organisation: organisation.id,
    });
    expect(codeOf(await stranger.attempt(One, { id: made.id }))).toBe(
      "documents.errors.not-found",
    );
    const taken = await stranger.attempt(Create, {
      input: { name: "Taken", sourceKey: made.sourceKey },
    });
    expect(codeOf(taken)).toBe("documents.errors.file-not-found");
    const read = await download(made.sourceKey, owner.token, organisation.id);
    expect(read.status).not.toBe(200);
  });
});
