import { describe, expect, test } from "bun:test";
import { errorOf } from "~/media";
import { reportWithFiles, setup, useMediaS3 } from "~/reports-triage";
import { env } from "../../../config/env";
import { serverTicketSecret } from "../intake.secret";
import { signDownload } from "../utils/file-tickets.utils";

useMediaS3();

const FullLinks = `query($projectId: ID!) {
  clientReports(projectId: $projectId) { nodes { files { mime downloadUrl } } }
}`;

type Setup = Awaited<ReturnType<typeof setup>>;
const BASE = "https://api.pulsarix.test/public/report-files/";
const onApi = (url: string) =>
  url.replace(env.UI_ORIGIN, "https://api.pulsarix.test");
const get = (w: Setup, url: string, method = "GET") =>
  w.kit.kit.app.fetch(new Request(onApi(url), { method }));

// A report with a picture and a PDF, and the full links the owner reads.
async function fullLinks(w: Setup) {
  await reportWithFiles(w.kit);
  const read = await w.kit.asOwner.call<{
    clientReports: {
      nodes: { files: { mime: string; downloadUrl: string }[] }[];
    };
  }>(FullLinks, { projectId: w.kit.project.id });
  return read.clientReports.nodes[0]?.files ?? [];
}

describe("ClientReportFile.downloadUrl and GET /public/report-files/<ticket>", () => {
  test("an agent reads a quarantined picture and PDF with no header; HEAD too", async () => {
    const w = await setup();
    const [picture, document] = await fullLinks(w);
    expect(
      picture?.downloadUrl.startsWith(`${env.UI_ORIGIN}/public/report-files/`),
    ).toBe(true);

    const image = await get(w, picture?.downloadUrl as string);
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/webp");
    expect(image.headers.get("cache-control")).toBe("no-store");
    expect(image.headers.get("x-content-type-options")).toBe("nosniff");
    expect(image.headers.get("x-robots-tag")).toBe("noindex");
    expect((await image.arrayBuffer()).byteLength).toBeGreaterThan(0);
    expect((await get(w, picture?.downloadUrl as string, "HEAD")).status).toBe(
      200,
    );

    const file = await get(w, document?.downloadUrl as string);
    expect(file.status).toBe(200);
    expect(file.headers.get("content-type")).toBe("application/pdf");
    expect(file.headers.get("content-disposition")).toContain("attachment");
    expect((await get(w, picture?.downloadUrl as string, "POST")).status).toBe(
      405,
    );
  }, 120_000);

  test("a viewer without issue:write gets no link", async () => {
    const w = await setup();
    await reportWithFiles(w.kit);
    const refused = await w
      .as(w.viewer.token)
      .call(FullLinks, { projectId: w.kit.project.id })
      .then(
        () => false,
        () => true,
      );
    expect(refused).toBe(true);
  }, 120_000);

  test("a forged, tampered, expired or upload ticket is a 403; another organisation's folder is a 404", async () => {
    const w = await setup();
    const [picture] = await fullLinks(w);
    const url = picture?.downloadUrl as string;
    const signed = url.slice(url.lastIndexOf("/") + 1);
    const [payload, mac] = signed.split(".") as [string, string];
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
    const forged = (value: object) =>
      `${BASE}${Buffer.from(JSON.stringify(value)).toString("base64url")}.${mac}`;
    const expired = signDownload(serverTicketSecret(), {
      organisationId: claims.organisationId,
      key: claims.key,
      size: claims.size,
      expiresAt: Date.now() - 1_000,
    });
    for (const target of [
      `${BASE}${signed}x`,
      `${BASE}nonsense`,
      forged({ ...claims, size: "256" }),
      forged({ ...claims, organisationId: "f".repeat(24) }),
      `${BASE}${expired}`,
    ]) {
      const answer = await w.kit.kit.app.fetch(new Request(target));
      expect(answer.status).toBe(403);
      expect((await errorOf(answer)).extensions["code"]).toBe(
        "intake.errors.download-link-invalid",
      );
      expect(answer.headers.get("cache-control")).toBe("no-store");
    }
    const other = signDownload(serverTicketSecret(), {
      organisationId: "e".repeat(24),
      key: claims.key,
      size: claims.size,
      expiresAt: Date.now() + 60_000,
    });
    expect(
      (await w.kit.kit.app.fetch(new Request(`${BASE}${other}`))).status,
    ).toBe(404);
  }, 120_000);
});
