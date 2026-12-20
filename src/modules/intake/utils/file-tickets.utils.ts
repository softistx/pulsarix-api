import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { pdfSize, previewSize } from "../intake.files.kinds";

// A read ticket: the signed link the team's `ClientReportFile.downloadUrl`
// carries, so an agent that cannot send the session headers (an MCP client)
// can fetch one file. It names the organisation, the file's storage key, the
// rendition and the deadline, and nothing else. The signing key is derived
// from the upload tickets' secret for this purpose alone, and the payload
// repeats the purpose, so an upload ticket never reads as a download link
// and a download link never as an upload ticket.
export const DOWNLOAD_MINUTES = 10;
const PURPOSE = "report-file-read";
export const DOWNLOAD_FILES_PATH = "/public/report-files";

const claims = z.object({
  purpose: z.literal(PURPOSE),
  organisationId: z.string().regex(/^[0-9a-f]{24}$/),
  key: z.string().regex(/^[0-9a-f-]{36}$/),
  size: z.enum(["full", pdfSize, previewSize]),
  expiresAt: z.number().int(),
});
export type DownloadClaims = Omit<z.infer<typeof claims>, "purpose">;

const keyOf = (secret: string) =>
  createHmac("sha256", secret).update(`pulsarix ${PURPOSE} ticket`).digest();

const mac = (secret: string, payload: string) =>
  createHmac("sha256", keyOf(secret)).update(payload).digest("base64url");

// `<payload>.<signature>`, both base64url.
export function signDownload(secret: string, given: DownloadClaims): string {
  const payload = Buffer.from(
    JSON.stringify({ purpose: PURPOSE, ...given }),
  ).toString("base64url");
  return `${payload}.${mac(secret, payload)}`;
}

// The claims of a link whose signature holds and whose deadline is ahead of
// `now`, or null for anything else (damaged, forged, another purpose, expired).
export function readDownload(
  secret: string,
  token: string,
  now: number = Date.now(),
): DownloadClaims | null {
  if (token.length > 1_000) return null;
  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) return null;
  const expected = Buffer.from(mac(secret, payload));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  try {
    const parsed = claims.safeParse(
      JSON.parse(Buffer.from(payload, "base64url").toString("utf8")),
    );
    if (!parsed.success || parsed.data.expiresAt <= now) return null;
    const { purpose: _purpose, ...claimed } = parsed.data;
    return claimed;
  } catch {
    return null;
  }
}

// The absolute link: the public origin the API is served on, the signed ticket.
export function downloadLink(
  origin: string,
  secret: string,
  given: Omit<DownloadClaims, "expiresAt">,
  now: number = Date.now(),
): string {
  const ticket = signDownload(secret, {
    ...given,
    expiresAt: now + DOWNLOAD_MINUTES * 60_000,
  });
  return `${origin.replace(/\/+$/, "")}${DOWNLOAD_FILES_PATH}/${ticket}`;
}
