import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { goodReport } from "~/intake";
import { AddComment, b64, Generate, world } from "~/notify";
import { One, type Thread } from "~/requests-team";
import { Comments, world as threadWorld } from "~/thread";
import { IDENTITY_HEADER } from "./identity.service";

const BODY = (id: string) =>
  `## Fixed\n\n**Deployed** by @[Ada_L](${id}), see [notes](/issues/1)`;
const READ = "Fixed\n\nDeployed by @Ada_L, see notes";

describe("a public markdown comment, as a reporter reads it", () => {
  test("in the widget's thread, without marks or ids; their message is plain", async () => {
    const w = await threadWorld();
    const id = await w.host.file("u1");
    const { acceptClientReport } = await w.kit.asOwner.call<{
      acceptClientReport: { issueId: string };
    }>(
      `mutation($id: ID!, $projectId: ID!) { acceptClientReport(id: $id, projectId: $projectId) { issueId } }`,
      { id },
    );
    const { issueId } = acceptClientReport;
    await w.say("u1", id, "**mine**");
    await w.kit.asOwner.call(AddComment, {
      issueId,
      input: { body: BODY(w.kit.owner.id), format: "markdown", public: true },
    });

    const entries = await w.thread("u1", id);
    expect(entries.map((entry) => entry.body)).toEqual(["**mine**", READ]);

    const team = await w.kit.asOwner.call<{
      comments: { nodes: { source: string }[] };
    }>(Comments.replace("authorId", "authorId format"), { issueId });
    expect(team.comments.nodes).toMatchObject([
      { source: "CLIENT", format: "plain" },
      { source: "TEAM", format: "markdown" },
    ]);
  });

  test("on the tracking page, in the team's thread and in the e-mail", async () => {
    const w = await world();
    try {
      const { generateWidgetIdentitySecret } = await w.kit.asOwner.call<{
        generateWidgetIdentitySecret: { secret: string };
      }>(Generate, { keyId: w.kit.key.id });
      const iat = Math.floor(Date.now() / 1000);
      const claims = b64(
        JSON.stringify({
          sub: "u1",
          aud: w.kit.key.publicKey,
          email: "una@client.test",
          iat,
          exp: iat + 3600,
        }),
      );
      const identity = `${claims}.${b64(createHmac("sha256", generateWidgetIdentitySecret.secret).update(claims).digest())}`;

      const anonymous = await w.accepted();
      w.clearIp();
      const { body } = await w.kit.submit(goodReport(), {
        [IDENTITY_HEADER]: identity,
      });
      const known = (
        body as unknown as {
          data: { submitClientReport: { reportId: string } };
        }
      ).data.submitClientReport.reportId;
      await w.kit.intake.settled();
      await w.kit.asOwner.call(
        `mutation($id: ID!, $issueId: ID!, $projectId: ID!) { linkClientReport(id: $id, issueId: $issueId, projectId: $projectId) { id } }`,
        { id: known, issueId: anonymous.issueId },
      );
      w.kit.mailer.clear();
      await w.kit.asOwner.call(AddComment, {
        issueId: anonymous.issueId,
        input: { body: BODY(w.kit.owner.id), format: "markdown", public: true },
      });

      const team = await w.kit.asOwner.call<Thread>(One, {
        id: anonymous.reportId,
      });
      expect(team.clientReport?.thread.map((entry) => entry.body)).toContain(
        READ,
      );

      expect(await w.run(known)).toBe("sent");
      const mail = w.kit.mailer.sent.at(-1);
      expect(mail?.text).toContain("Deployed by @Ada_L, see notes");
      expect(mail?.text).not.toContain("**");
      expect(mail?.text).not.toContain(w.kit.owner.id);

      w.kit.mailer.clear();
      expect(await w.run(anonymous.reportId)).toBe("sent");
      const token = JSON.stringify(w.kit.mailer.sent).match(
        /\/track\/([\w.-]+)/,
      )?.[1] as string;
      const tracked = (await w.kit.track(token)).body?.data as unknown as {
        clientReportStatus: { replies: { body: string }[] };
      };
      expect(tracked.clientReportStatus.replies.map((r) => r.body)).toEqual([
        READ,
      ]);
    } finally {
      w.restore();
    }
  });
});
