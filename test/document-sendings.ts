import { expect } from "bun:test";
import { createMemoryMailer } from "@softistx/mail";
import type { TestS3 } from "@softistx/s3/testing";
import { ObjectId } from "mongodb";
import { coreMongo, tenancy } from "../src/config/db";
import { SYSTEM_ACTOR } from "../src/core/shared/actors";
import { clientHeader } from "../src/http/csrf";
import type { MailJob } from "../src/modules/documents/documents.dispatch";
import { sendSigningMail } from "../src/modules/documents/services/sending-mail.service";
import { authApp, memberWith, ownerWithOrganisation } from "./auth";
import { plainPdf } from "./documents";
import { call, startMediaS3 } from "./media";

// What the specs of the sent documents share: the app with its storage, a
// published template, and the e-mail the background would have sent.
export const uiOrigin = "https://ui.pulsarix.test";

// The signing limit as a spec sets it: `left` tries, then refused.
export const signingLimit = { left: Number.POSITIVE_INFINITY, asked: 0 };

const limits = {
  organisationCreate: {
    consume: async () => ({ allowed: true, retryAfter: 0 }),
  },
  signingIp: {
    async consume() {
      signingLimit.asked += 1;
      signingLimit.left -= 1;
      return { allowed: signingLimit.left >= 0, retryAfter: 60_000 };
    },
  },
};

export const sendingFields = `id templateId documentName versionNumber state
  signers { name email language } message declineReason sentAt expiresAt openedAt
  declinedAt cancelledAt remindedAt mailPending events { kind by }`;
export const Send = `mutation($input: CreateDocumentSendingInput!) {
  createDocumentSending(input: $input) { ${sendingFields} } }`;
export const Sending = `query($id: ID!) {
  documentSending(id: $id) { ${sendingFields} } }`;
export const Remind = `mutation($id: ID!) {
  remindDocumentSending(id: $id) { ${sendingFields} } }`;
export const Cancel = `mutation($id: ID!) {
  cancelDocumentSending(id: $id) { ${sendingFields} } }`;
export const Resend = `mutation($id: ID!) {
  resendDocumentSending(id: $id) { ${sendingFields} } }`;

export interface SendingRow {
  id: string;
  templateId: string;
  documentName: string;
  versionNumber: number;
  state: string;
  message: string | null;
  signers: { name: string; email: string; language: string }[];
  declineReason: string | null;
  sentAt: string;
  expiresAt: string;
  openedAt: string | null;
  declinedAt: string | null;
  cancelledAt: string | null;
  remindedAt: string | null;
  mailPending: boolean;
  events: { kind: string; by: string | null }[];
}

export const signer = { name: "Ada Signer", email: "ada@example.com" };

export async function startSendings() {
  const { s3, media } = await startMediaS3();
  const kit = authApp({ media, limits });
  const { owner, organisation } = await ownerWithOrganisation(kit);
  const member = await memberWith(kit, organisation.id, owner.token, "member");
  const other = await ownerWithOrganisation(kit, "South Star");
  const as = kit.client(owner.token, { organisation: organisation.id });
  return { s3, kit, owner, organisation, member, other, as };
}

export type SendingsWorld = Awaited<ReturnType<typeof startSendings>>;

export const stop = (s3: TestS3 | undefined) => s3?.stop();

// A template with one signature field, published unless asked otherwise.
// `extra` adds fields beside the signature.
export async function template(
  world: SendingsWorld,
  publish = true,
  extra: Record<string, unknown>[] = [],
) {
  const bytes = await plainPdf();
  const response = await call(world.kit.app, "/media/documents", {
    method: "PUT",
    token: world.owner.token,
    organisation: world.organisation.id,
    headers: {
      "content-type": "application/pdf",
      "content-length": String(bytes.length),
    },
    body: bytes as unknown as BodyInit,
  });
  expect(response.status).toBe(200);
  const { key } = (await response.json()) as { key: string };
  const { createDocumentTemplate } = await world.as.call<{
    createDocumentTemplate: { id: string };
  }>(
    `mutation($input: CreateDocumentTemplateInput!) {
      createDocumentTemplate(input: $input) { id } }`,
    { input: { name: "Agreement", sourceKey: key } },
  );
  const { id } = createDocumentTemplate;
  const field = {
    id: "sign",
    kind: "signature",
    label: "Signature",
    page: 0,
    x: 0.5,
    y: 0.8,
    width: 0.3,
    height: 0.1,
  };
  await world.as.call(
    `mutation($id: ID!, $input: UpdateDocumentTemplateInput!) {
      updateDocumentTemplate(id: $id, input: $input) { id } }`,
    { id, input: { fields: [field, ...extra] } },
  );
  if (publish) {
    await world.as.call(
      `mutation($id: ID!) { publishDocumentTemplate(id: $id) { id } }`,
      { id },
    );
  }
  return id;
}

export async function send(
  world: SendingsWorld,
  language?: string,
  extra: Record<string, unknown>[] = [],
) {
  const data = await world.as.call<{ createDocumentSending: SendingRow }>(
    Send,
    {
      input: {
        templateId: await template(world, true, extra),
        signers: [{ ...signer, ...(language && { language }) }],
      },
    },
  );
  return data.createDocumentSending;
}

export async function read(world: SendingsWorld, id: string) {
  const data = await world.as.call<{ documentSending: SendingRow }>(Sending, {
    id,
  });
  return data.documentSending;
}

export const sendings = async (world: SendingsWorld) =>
  (await tenancy.databaseOf(world.organisation.id)).as(SYSTEM_ACTOR).db
    .documentSendings;

export const stored = async (world: SendingsWorld, id: string) => {
  const found = await (await sendings(world)).findById(new ObjectId(id));
  if (!found) throw new Error("no sending");
  return found;
};

export const mailDeps = (mailer = createMemoryMailer()) => ({
  organisation: async (id: ObjectId) =>
    (await coreMongo.db.organisations.findById(id)) ?? null,
  tenancy,
  mailer,
  from: { name: "pulsarix", address: "noreply@pulsarix.test" },
  uiOrigin,
  clock: () => new Date(),
});

export const jobOf = async (
  world: SendingsWorld,
  id: string,
): Promise<MailJob> => ({
  organisationId: world.organisation.id,
  sendingId: id,
  mail: (await stored(world, id)).mailNo,
});

// Runs the waiting e-mail as the queue would, and answers its link's token.
export async function deliver(world: SendingsWorld, id: string) {
  const mailer = createMemoryMailer();
  const outcome = await sendSigningMail(
    mailDeps(mailer),
    await jobOf(world, id),
  );
  expect(outcome).toBe("sent");
  const token = /\/s\/([\w.-]+)/.exec(mailer.sent[0]?.text ?? "")?.[1];
  if (!token) throw new Error("no link");
  return { token, mail: mailer.sent[0] };
}

const operations = {
  open: "signingDocument",
  decline: "declineSigningDocument",
  sign: "signDocument",
} as const;

// A signer's persisted operation, as the signing page posts it.
export async function signerAsks(
  world: SendingsWorld,
  operation: keyof typeof operations,
  variables: Record<string, unknown>,
  headers: Record<string, string> = { [clientHeader]: "spec" },
) {
  const response = await world.kit.app.fetch(
    new Request(`${uiOrigin}/public/graphql`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ id: operations[operation], variables }),
    }),
  );
  const answer = (await response.json()) as {
    data?: Record<string, never> | null;
    errors?: { extensions: { code: string } }[];
  };
  return {
    status: response.status,
    data: answer.data?.[operations[operation]] as
      | Record<string, unknown>
      | undefined,
    code: answer.errors?.[0]?.extensions.code,
  };
}

export const file = (
  world: SendingsWorld,
  token: string,
  method = "GET",
  headers: Record<string, string> = {},
) =>
  call(world.kit.app, "/public/signing/file", {
    method,
    headers: { "x-pulsarix-signing": token, ...headers },
  });
