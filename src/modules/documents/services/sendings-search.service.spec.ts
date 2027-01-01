import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  Cancel,
  Send,
  type SendingRow,
  type SendingsWorld,
  sendings,
  startSendings,
  stop,
  template,
} from "~/document-sendings";
import { codeOf } from "~/http";

let world: SendingsWorld;
let templateId: string;
let elodie: string;
let bob: string;
let late: string;

const create = async (name: string, email: string) => {
  const data = await world.as.call<{ createDocumentSending: SendingRow }>(
    Send,
    {
      input: { templateId, signers: [{ name, email }] },
    },
  );
  return data.createDocumentSending.id;
};

beforeAll(async () => {
  world = await startSendings();
  templateId = await template(world);
  elodie = await create("\u00c9lodie Martin", "elodie@acme.example");
  bob = await create("Bob Stone", "bob@other.example");
  late = await create("Carl Late", "carl@acme.example");
  await world.as.call(Cancel, { id: bob });
  // Past its date, not yet swept.
  await (await sendings(world)).raw.updateOne(
    { "signers.email": "carl@acme.example" },
    { $set: { expiresAt: new Date(Date.now() - 1000) } },
  );
}, 300_000);
afterAll(() => stop(world?.s3), 60_000);

const List = `query($filter: DocumentSendingFilter) {
  documentSendings(filter: $filter) { nodes { id } } }`;
const Counts = `query($templateId: ID, $search: String) {
  documentSendingCounts(templateId: $templateId, search: $search) {
    sent opened signed declined expired cancelled } }`;

const found = async (filter: Record<string, unknown>) => {
  const data = await world.as.call<{
    documentSendings: { nodes: { id: string }[] };
  }>(List, { filter });
  return data.documentSendings.nodes.map((node) => node.id);
};

const counts = async (variables: Record<string, unknown> = {}) =>
  (
    await world.as.call<{ documentSendingCounts: Record<string, number> }>(
      Counts,
      variables,
    )
  ).documentSendingCounts;

const none = {
  sent: 0,
  opened: 0,
  signed: 0,
  declined: 0,
  expired: 0,
  cancelled: 0,
};

describe("searching sendings", () => {
  test("matches inside words, in any order, over name, e-mail and document", async () => {
    expect(await found({ search: "ARTI elod" })).toEqual([elodie]);
    expect(await found({ search: "acme.ex" })).toEqual([late, elodie]);
    expect(await found({ search: "greem bob" })).toEqual([bob]);
    expect(await found({ search: "elodie stone" })).toEqual([]);
    expect(await found({ search: "  " })).toEqual([late, bob, elodie]);
    expect(await found({ search: "acme", state: "expired" })).toEqual([late]);
    expect(await found({ search: "acme", state: "sent" })).toEqual([elodie]);
  });
});

describe("documentSendingCounts", () => {
  test("counts each state as the list filters it, under the same search", async () => {
    const all = { ...none, sent: 1, expired: 1, cancelled: 1 };
    expect(await counts()).toEqual(all);
    expect(await counts({ templateId })).toEqual(all);
    expect(await counts({ search: "acme" })).toEqual({
      ...none,
      sent: 1,
      expired: 1,
    });
    expect(await counts({ templateId: "0123456789abcdef01234567" })).toEqual(
      none,
    );
  });

  test("never counts another organisation's sendings, and is for managers", async () => {
    const other = world.kit.client(world.other.owner.token, {
      organisation: world.other.organisation.id,
    });
    const theirs = await other.call<{ documentSendingCounts: unknown }>(
      Counts,
      { search: "acme" },
    );
    expect(theirs.documentSendingCounts).toEqual(none);
    const member = world.kit.client(world.member.token, {
      organisation: world.organisation.id,
    });
    expect(codeOf(await member.attempt(Counts, {}))).toBe(
      "auth.errors.forbidden",
    );
  });
});
