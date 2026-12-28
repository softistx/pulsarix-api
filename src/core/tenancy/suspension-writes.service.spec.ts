import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { CreateIssue, CreateProject } from "~/attachments";
import { goodReport } from "~/intake";
import { call, errorOf, pdf } from "~/media";
import { world } from "~/notify";
import { OPS, worldWith } from "~/tracking";
import { declared, media, send, shot, ticketsOf, useMediaS3 } from "~/uploads";
import { type AppTenancy, coreMongo } from "../../config/db";
import { UNSUBSCRIBE_PATH } from "../../modules/intake/intake.unsubscribe";
import { purgeAllReportFiles } from "../../modules/intake/services/files-retention.service";
import { sendReporterMail } from "../../modules/intake/services/reporter-mail.service";
import { snapshotAll } from "../../modules/sprints/sprints.server";
import { sweepLostRuns } from "../../modules/workflow/workflow.sweep";
import { organisationSuspended } from "./suspension";

const suspendedCode = "tenancy.errors.organization-suspended";

useMediaS3();

const suspend = (id: string, at: Date | null = new Date()) =>
  coreMongo.db.organisations.update(new ObjectId(id), { suspendedAt: at });

describe("the other write families of a suspended organisation", () => {
  test("refuses the reporter, the upload ticket and the attachment routes", async () => {
    const w = await worldWith(media);
    const { token } = await w.report();
    const sent = await w.kit.submit(goodReport({ files: [declared(shot)] }));
    const ticket = ticketsOf(sent)[0] as ReturnType<typeof ticketsOf>[number];
    const { createProject } = await w.kit.asOwner.call<{
      createProject: { id: string };
    }>(CreateProject, { input: { key: "ATT", name: "Files" } });
    const { createIssue } = await w.kit.asOwner.call<{
      createIssue: { id: string };
    }>(CreateIssue, {
      input: { projectId: createProject.id, title: "An issue" },
    });
    await suspend(w.kit.organisation.id);

    const open = new Set([
      "clientReportStatus",
      "trackingEmails",
      "trackingErase",
    ]);
    // The erasure last: the link is unknown afterwards.
    const ops = OPS.toSorted(
      ([a], [b]) =>
        Number(a === "trackingErase") - Number(b === "trackingErase"),
    );
    for (const [id, variables] of ops) {
      const { body } = await w.ui(id, token, variables);
      const code = body?.errors?.[0]?.extensions?.["code"];
      // Reading stays open, and the reporter's own choices.
      expect([id, code]).toEqual([
        id,
        open.has(id) ? undefined : suspendedCode,
      ]);
    }

    const refusedTicket = await send(w.kit, ticket);
    expect(refusedTicket.status).toBe(403);

    const attachment = await call(
      w.kit.kit.app,
      `/media/attachments?ownerType=issue&ownerId=${createIssue.id}&fileName=a`,
      {
        method: "PUT",
        token: w.kit.owner.token,
        organisation: w.kit.organisation.id,
        headers: { "content-type": "application/pdf" },
        body: pdf() as unknown as BodyInit,
      },
    );
    expect((await errorOf(attachment)).extensions["code"]).toBe(suspendedCode);
    expect(attachment.status).toBe(403);

    await suspend(w.kit.organisation.id, null);
    expect((await send(w.kit, ticket)).status).toBe(200);
  }, 120_000);

  test("holds the reporter's mail back, and still lets them unsubscribe", async () => {
    const w = await world();
    try {
      const { reportId, issueId } = await w.accepted();
      await w.comment(issueId, "Before", true);
      expect(await w.run(reportId)).toBe("sent");
      const link = w.kit.mailer.sent[0]?.text.match(
        new RegExp(`${UNSUBSCRIBE_PATH}/(\\S+)`),
      )?.[1] as string;
      const post = () =>
        w.kit.kit.app.fetch(
          new Request(`https://api.pulsarix.test${UNSUBSCRIBE_PATH}/${link}`, {
            method: "POST",
          }),
        );
      const report = () =>
        w.mongo.db.clientReports.findFirst({ email: "r@client.test" });
      await w.comment(issueId, "Pending", true);
      await suspend(w.kit.organisation.id);
      const run = () =>
        sendReporterMail(
          {
            ...w.deps(),
            suspended: (id) => organisationSuspended(coreMongo, id),
          },
          { organisationId: w.kit.organisation.id, reportId },
        );
      expect(await run()).toBe("skipped");

      await suspend(w.kit.organisation.id, null);
      // The mail held back leaves once restored.
      expect(await run()).toBe("sent");
      await suspend(w.kit.organisation.id);
      expect((await post()).status).toBe(200);
      expect(await report()).toMatchObject({ emailsOff: true });
    } finally {
      w.restore();
    }
  }, 120_000);

  test("the sweeps touch nothing of a suspended organisation", async () => {
    const untouchable = new Proxy(
      {},
      {
        get: () => {
          throw new Error("a suspended organisation was touched");
        },
      },
    );
    const only = {
      eachTenant: async (run: (tenant: object, mongo: object) => unknown) => [
        {
          ok: true,
          value: await run(
            { _id: new ObjectId(), suspendedAt: new Date() },
            untouchable,
          ),
        },
      ],
    } as unknown as AppTenancy;

    expect(await sweepLostRuns(only)).toBe(0);
    await snapshotAll(only);
    await purgeAllReportFiles(only, media);
  });
});
