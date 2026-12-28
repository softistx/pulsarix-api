import { beforeAll, describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import {
  AcceptInvitation,
  InviteMember,
  proveEmail,
  signedUp,
  tokenSent,
  uniqueEmail,
} from "~/auth";
import { codeOf } from "~/http";
import { codeOfBody, goodReport } from "~/intake";
import { call, errorOf, png } from "~/media";
import { operatorAccount, operatorsOf, Restore, Suspend } from "~/operators";
import { kitWithMedia, useMediaS3 } from "~/uploads";
import { tenancy } from "../../config/db";
import { eraseAll } from "../../modules/intake/services/retention.service";

const suspendedCode = "tenancy.errors.organization-suspended";
const DAY = 86_400_000;

useMediaS3();

let kit: Awaited<ReturnType<typeof kitWithMedia>>;
let operator: Awaited<ReturnType<typeof signedUp>>;
let invitee: Awaited<ReturnType<typeof signedUp>>;
let invitation: string;

beforeAll(async () => {
  kit = await kitWithMedia();
  await operatorsOf(kit.kit).prepare();
  operator = await operatorAccount(kit.kit, "admin");
  const email = uniqueEmail("late");
  await kit.asOwner.call(InviteMember, {
    input: { email, name: "Late", role: "member" },
  });
  await kit.kit.settled();
  invitation = tokenSent(kit.kit, email, "invitation");
  invitee = await signedUp(kit.kit, "Late", email);
  await proveEmail(kit.kit, email);
}, 300_000);

const console_ = (query: string) =>
  kit.kit.client(operator.token).call(query, { id: kit.organisation.id });

const createProject = (key: string) =>
  kit.asOwner.attempt(
    `mutation($input: CreateProjectInput!) { createProject(input: $input) { id } }`,
    { input: { key, name: key } },
  );

const uploadLogo = () =>
  call(kit.kit.app, "/media/logos", {
    method: "PUT",
    token: kit.owner.token,
    organisation: kit.organisation.id,
    headers: { "content-type": "image/png" },
    body: png(64, 64),
  });

const accept = () =>
  kit.kit
    .client(invitee.token)
    .attempt(AcceptInvitation, { token: invitation });

// A declined report old enough for the retention job.
async function dueReport() {
  const { body } = await kit.submit(goodReport({ email: "r@client.test" }));
  const data = body?.data as unknown as {
    submitClientReport: { reportId: string };
  };
  const mongo = await tenancy.databaseOf(kit.organisation.id);
  const id = new ObjectId(data.submitClientReport.reportId);
  await mongo.db.clientReports.update(id, {
    state: "declined",
    decidedAt: new Date(Date.now() - 200 * DAY),
  });
  return async () => (await mongo.db.clientReports.findById(id))?.email;
}

describe("a suspended organisation", () => {
  test("is read-only everywhere, and writes again once restored", async () => {
    const emailOfDue = await dueReport();
    await console_(Suspend);

    expect(codeOf(await createProject("DEF"))).toBe(suspendedCode);
    expect(codeOf(await accept())).toBe(suspendedCode);
    const logo = await uploadLogo();
    expect(logo.status).toBe(403);
    expect((await errorOf(logo)).extensions["code"]).toBe(suspendedCode);
    const report = await kit.submit(goodReport());
    expect(codeOfBody(report.body)).toBe(suspendedCode);

    const read = await kit.asOwner.call<{
      organisation: { suspendedAt: string };
    }>(`{ organisation { id suspendedAt } }`);
    expect(read.organisation.suspendedAt).not.toBeNull();

    await eraseAll(tenancy, new Date(), () => {});
    expect(await emailOfDue()).toBe("r@client.test");

    await console_(Restore);
    await eraseAll(tenancy, new Date(), () => {});
    expect(await emailOfDue()).toBeNull();
    expect((await createProject("DEF")).errors).toBeUndefined();
    expect((await uploadLogo()).status).toBe(200);
    expect((await accept()).errors).toBeUndefined();
    const sent = await kit.submit(goodReport());
    expect(sent.body?.errors).toBeUndefined();
  }, 60_000);
});
