import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { memberWith } from "~/auth";
import {
  Send,
  type SendingRow,
  type SendingsWorld,
  signer,
  startSendings,
  stop,
  template,
} from "~/document-sendings";
import { codeOf } from "~/http";
import { tenancy } from "../../../config/db";

interface Versioned {
  id: string;
  versionNumber: number;
  version: { number: number; pageCount: number; fields: { id: string }[] };
}

const versionFields = `id versionNumber
  version { number pageCount fields { id } }`;
const One = `query($id: ID!) { documentSending(id: $id) { ${versionFields} } }`;
const Page = `{ documentSendings { nodes { ${versionFields} } } }`;

const fieldIds = (sending: Versioned) =>
  sending.version.fields.map((field) => field.id);

let world: SendingsWorld;
let first: string;
let second: string;

const sendFrom = async (templateId: string) =>
  (
    await world.as.call<{ createDocumentSending: SendingRow }>(Send, {
      input: { templateId, signers: [signer] },
    })
  ).createDocumentSending.id;

// One template, sent, published again with one field more, sent again.
beforeAll(async () => {
  world = await startSendings();
  const templateId = await template(world);
  first = await sendFrom(templateId);
  const { documentTemplate } = await world.as.call<{
    documentTemplate: { fields: Record<string, unknown>[] };
  }>(
    `query($id: ID!) { documentTemplate(id: $id) {
      fields { id kind label required page x y width height } } }`,
    { id: templateId },
  );
  const added = { id: "date", kind: "date", label: "Date", page: 0 };
  await world.as.call(
    `mutation($id: ID!, $input: UpdateDocumentTemplateInput!) {
      updateDocumentTemplate(id: $id, input: $input) { id } }`,
    {
      id: templateId,
      input: {
        fields: [
          ...documentTemplate.fields,
          { ...added, x: 0.1, y: 0.1, width: 0.2, height: 0.05 },
        ],
      },
    },
  );
  await world.as.call(
    `mutation($id: ID!) { publishDocumentTemplate(id: $id) { id } }`,
    { id: templateId },
  );
  second = await sendFrom(templateId);
}, 300_000);
afterAll(() => stop(world?.s3), 60_000);

describe("DocumentSending.version", () => {
  test("keeps the fields of the version sent after a new publication", async () => {
    const { documentSending } = await world.as.call<{
      documentSending: Versioned;
    }>(One, { id: first });
    expect(documentSending).toMatchObject({
      versionNumber: 1,
      version: { number: 1, pageCount: 1 },
    });
    expect(fieldIds(documentSending)).toEqual(["sign"]);
  });

  test("reads the versions of a list at once", async () => {
    const db = dbOf(await tenancy.databaseOf(world.organisation.id));
    const ns = `${db.databaseName}.documentTemplateVersions`;
    await db.command({ profile: 2 });
    const { documentSendings } = await world.as.call<{
      documentSendings: { nodes: Versioned[] };
    }>(Page);
    await db.command({ profile: 0 });
    const reads = await db.collection("system.profile").find({ ns }).toArray();
    expect(reads).toHaveLength(1);
    expect(documentSendings.nodes.map(fieldIds)).toEqual([
      ["sign", "date"],
      ["sign"],
    ]);
    expect(documentSendings.nodes.map((node) => node.version.number)).toEqual([
      2, 1,
    ]);
  });

  test("is read by an administrator, never a member", async () => {
    const { organisation, owner, kit } = world;
    const admin = await memberWith(kit, organisation.id, owner.token, "admin");
    const as = (token: string) =>
      kit.client(token, { organisation: organisation.id });
    const { documentSending } = await as(admin.token).call<{
      documentSending: Versioned;
    }>(One, { id: second });
    expect(documentSending.version.number).toBe(2);
    expect(
      codeOf(await as(world.member.token).attempt(One, { id: second })),
    ).toBe("auth.errors.forbidden");
  });

  test("stays in its organisation", async () => {
    const other = world.kit.client(world.other.owner.token, {
      organisation: world.other.organisation.id,
    });
    expect(codeOf(await other.attempt(One, { id: first }))).toBe(
      "documents.errors.sending-not-found",
    );
  });
});
